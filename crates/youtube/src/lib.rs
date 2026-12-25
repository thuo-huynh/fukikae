//! YouTube captions through the unofficial InnerTube player endpoint (ADR 0002).
//! The video itself is never downloaded; for a video without Japanese captions the
//! audio stream alone is fetched to make captions (ADR 0008) and deleted afterwards.
//! YouTube changes this endpoint from time to time, so all of it lives here, and the
//! app always offers a subtitle file instead.
use std::fs::File;
use std::io::{Read, Write};
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use fukikae_core::subtitle::Cue;

pub mod ytdlp;
use serde_json::{json, Value};

#[derive(Debug, thiserror::Error)]
pub enum YtError {
    #[error("network: {0}")]
    Network(String),
    #[error("{0}")]
    Unplayable(String),
    /// The response no longer has the shape this adapter knows.
    #[error("unexpected response: {0}")]
    Changed(String),
    #[error("cancelled")]
    Cancelled,
    #[error("disk: {0}")]
    Disk(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Manual,
    /// Speech recognition by YouTube.
    Auto,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Track {
    pub lang: String,
    pub kind: Kind,
    pub url: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Player {
    pub title: String,
    pub duration_ms: Option<u64>,
    pub tracks: Vec<Track>,
    /// Audio-only streams that can be fetched directly (no signature to solve).
    pub audio: Vec<AudioFormat>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AudioFormat {
    pub itag: u32,
    pub mime: String,
    pub bitrate: u64,
    pub content_length: Option<u64>,
    pub url: String,
}

impl Player {
    /// The track for `lang` (or a regional variant such as ja-JP): manual first, then auto-generated.
    pub fn pick(&self, lang: &str) -> Option<&Track> {
        let matches = |t: &&Track| t.lang == lang || t.lang.split('-').next() == Some(lang);
        let all: Vec<&Track> = self.tracks.iter().filter(matches).collect();
        all.iter().find(|t| t.kind == Kind::Manual).or_else(|| all.first()).copied()
    }

    /// AAC in mp4 (itag 140) when there is one, else the smallest audio stream.
    pub fn best_audio(&self) -> Option<&AudioFormat> {
        self.audio.iter().find(|a| a.itag == 140).or_else(|| self.audio.iter().min_by_key(|a| a.bitrate))
    }
}

/// The 11-character video id of a YouTube link (watch, youtu.be, shorts, embed, live) or a bare id.
pub fn video_id(input: &str) -> Option<String> {
    let s = input.trim();
    let valid = |id: &str| id.len() == 11 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    if valid(s) {
        return Some(s.to_string());
    }
    let rest = s.strip_prefix("https://").or_else(|| s.strip_prefix("http://")).unwrap_or(s);
    let (host, path) = rest.split_once('/').unwrap_or((rest, ""));
    let host = host.strip_prefix("www.").or_else(|| host.strip_prefix("m.")).unwrap_or(host);
    let (path, query) = path.split_once('?').unwrap_or((path, ""));
    let id = match host {
        "youtu.be" => path.split('/').next(),
        "youtube.com" | "youtube-nocookie.com" | "music.youtube.com" => {
            if path == "watch" {
                query.split('&').find_map(|kv| kv.strip_prefix("v="))
            } else {
                let mut parts = path.split('/');
                match parts.next() {
                    Some("shorts" | "embed" | "live" | "v") => parts.next(),
                    _ => None,
                }
            }
        }
        _ => None,
    }?;
    valid(id).then(|| id.to_string())
}

/// `visitorData` from a watch page; InnerTube refuses most requests without it.
pub fn visitor_data(html: &str) -> Option<String> {
    let key = "\"visitorData\":\"";
    let start = html.find(key)? + key.len();
    let end = html[start..].find('"')?;
    Some(html[start..start + end].to_string()).filter(|v| !v.is_empty())
}

/// Title, length and caption tracks out of a player response.
pub fn parse_player(body: &str) -> Result<Player, YtError> {
    let v: Value = serde_json::from_str(body).map_err(|e| YtError::Changed(e.to_string()))?;
    let status = v["playabilityStatus"]["status"].as_str().unwrap_or("");
    if status != "OK" {
        let reason = v["playabilityStatus"]["reason"].as_str().unwrap_or(status);
        return Err(YtError::Unplayable(reason.to_string()));
    }
    let details = &v["videoDetails"];
    let tracks = v["captions"]["playerCaptionsTracklistRenderer"]["captionTracks"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|t| {
                    Some(Track {
                        lang: t["languageCode"].as_str()?.to_string(),
                        kind: if t["kind"].as_str() == Some("asr") { Kind::Auto } else { Kind::Manual },
                        url: t["baseUrl"].as_str()?.to_string(),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    let audio = v["streamingData"]["adaptiveFormats"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|f| {
                    let mime = f["mimeType"].as_str()?;
                    if !mime.starts_with("audio/") {
                        return None;
                    }
                    Some(AudioFormat {
                        itag: f["itag"].as_u64()? as u32,
                        mime: mime.to_string(),
                        bitrate: f["bitrate"].as_u64().unwrap_or(0),
                        content_length: f["contentLength"].as_str().and_then(|s| s.parse().ok()),
                        url: f["url"].as_str()?.to_string(),
                    })
                })
                .collect()
        })
        .unwrap_or_default();
    Ok(Player {
        title: details["title"].as_str().unwrap_or_default().to_string(),
        duration_ms: details["lengthSeconds"].as_str().and_then(|s| s.parse::<u64>().ok()).map(|s| s * 1000),
        tracks,
        audio,
    })
}

/// Caption events (`fmt=json3`) as Cues. Empty events are dropped and each Cue ends
/// no later than the next one starts, since auto-generated events overlap.
pub fn parse_json3(body: &str) -> Result<Vec<Cue>, YtError> {
    let v: Value = serde_json::from_str(body).map_err(|e| YtError::Changed(e.to_string()))?;
    let events = v["events"].as_array().ok_or_else(|| YtError::Changed("no events".into()))?;
    let mut cues: Vec<Cue> = Vec::new();
    for e in events {
        let Some(segs) = e["segs"].as_array() else { continue };
        let raw: String = segs.iter().filter_map(|s| s["utf8"].as_str()).collect();
        let text = join_lines(&raw);
        if text.is_empty() {
            continue;
        }
        let start = e["tStartMs"].as_u64().unwrap_or(0);
        let end = start + e["dDurationMs"].as_u64().unwrap_or(0);
        cues.push(Cue { start_ms: start, end_ms: end, text });
    }
    cues.sort_by_key(|c| c.start_ms);
    for i in 1..cues.len() {
        let next = cues[i].start_ms;
        if cues[i - 1].end_ms > next {
            cues[i - 1].end_ms = next.max(cues[i - 1].start_ms);
        }
    }
    Ok(cues)
}

/// Joins caption rows: no space between Japanese rows, one space between Latin words.
fn join_lines(raw: &str) -> String {
    let mut out = String::new();
    for row in raw.split('\n').map(str::trim).filter(|r| !r.is_empty()) {
        let latin = out.chars().last().is_some_and(|c| c.is_ascii_alphanumeric()) && row.chars().next().is_some_and(|c| c.is_ascii_alphanumeric());
        if latin {
            out.push(' ');
        }
        out.push_str(row);
    }
    out
}

/// Japanese (and Vietnamese, when there is one) captions for a video.
#[derive(Debug, Clone)]
pub struct Captions {
    pub title: String,
    pub duration_ms: Option<u64>,
    pub ja: Option<(Kind, Vec<Cue>)>,
    pub vi: Option<Vec<Cue>>,
}

const API_KEY: &str = "AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8";
const CLIENT_VERSION: &str = "1.62.27";
const USER_AGENT: &str = "com.google.android.apps.youtube.vr.oculus/1.62.27 (Linux; U; Android 12L; eureka-user Build/SQ3A.220605.009.A1) gzip";
const BROWSER_AGENT: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

/// An error status (429, 403…) is an answer: YouTube was reached and refused. Only a request
/// that got no answer is a network failure.
fn net(e: ureq::Error) -> YtError {
    match e {
        ureq::Error::StatusCode(_) => YtError::Unplayable(e.to_string()),
        e => YtError::Network(e.to_string()),
    }
}

/// The player response for a video, as the ANDROID_VR client gets it.
fn player(agent: &ureq::Agent, video_id: &str) -> Result<Player, YtError> {

    let watch = agent
        .get(&format!("https://www.youtube.com/watch?v={video_id}&hl=ja"))
        .header("User-Agent", BROWSER_AGENT)
        .header("Accept-Language", "ja,en;q=0.8")
        .call()
        .map_err(net)?
        .body_mut()
        .read_to_string()
        .map_err(net)?;
    let visitor = visitor_data(&watch).unwrap_or_default();

    let body = json!({
        "context": {"client": {
            "clientName": "ANDROID_VR", "clientVersion": CLIENT_VERSION, "androidSdkVersion": 32,
            "deviceMake": "Oculus", "deviceModel": "Quest 3", "osName": "Android", "osVersion": "12L",
            "hl": "ja", "gl": "JP", "visitorData": visitor,
        }},
        "videoId": video_id, "contentCheckOk": true, "racyCheckOk": true,
    });
    let body = agent
        .post("https://www.youtube.com/youtubei/v1/player")
        .header("User-Agent", USER_AGENT)
        .header("X-Goog-Api-Key", API_KEY)
        .header("X-Goog-Visitor-Id", &visitor)
        .send_json(&body)
        .map_err(net)?
        .body_mut()
        .read_to_string()
        .map_err(net)?;
    parse_player(&body)
}

/// The title in an oEmbed answer.
pub fn parse_title(body: &str) -> Option<String> {
    let v: Value = serde_json::from_str(body).ok()?;
    v["title"].as_str().map(str::trim).filter(|t| !t.is_empty()).map(str::to_string)
}

/// A video's title from YouTube's public oEmbed address, which still answers when the player
/// request is refused.
pub fn title(video_id: &str) -> Option<String> {
    let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(10))).build().into();
    let url = format!("https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v={video_id}");
    let body = agent.get(&url).call().ok()?.body_mut().read_to_string().ok()?;
    parse_title(&body)
}

/// YouTube's own picture of a video, as JPEG bytes: the wide one, or the small one every video has.
pub fn thumbnail(video_id: &str) -> Result<Vec<u8>, YtError> {
    let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(20))).build().into();
    let get = |name: &str| agent.get(format!("https://i.ytimg.com/vi/{video_id}/{name}.jpg")).call().and_then(|mut r| r.body_mut().read_to_vec());
    get("hq720").or_else(|_| get("mqdefault")).map_err(net)
}

/// Fetches the player response and captions over the network.
pub fn fetch(video_id: &str) -> Result<Captions, YtError> {
    let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(20))).build().into();
    let p = player(&agent, video_id)?;

    let get = |t: &Track| -> Result<Vec<Cue>, YtError> {
        let url = format!("{}&fmt=json3", t.url.replace("&fmt=srv3", ""));
        let body = agent.get(&url).header("User-Agent", USER_AGENT).call().map_err(net)?.body_mut().read_to_string().map_err(net)?;
        if body.trim().is_empty() {
            return Err(YtError::Changed("empty caption response".into()));
        }
        parse_json3(&body)
    };
    // A caption request YouTube refuses leaves the video without captions rather than
    // failing it: the learner can still watch and drop a subtitle file.
    let ja = p.pick("ja").and_then(|t| get(t).ok().filter(|c| !c.is_empty()).map(|c| (t.kind, c)));
    let vi = match p.pick("vi") {
        Some(t) if t.kind == Kind::Manual => get(t).ok(),
        _ => None,
    };
    Ok(Captions { title: p.title, duration_ms: p.duration_ms, ja, vi })
}

/// Downloads only the audio stream of a video to `dest`, to make captions. `progress(done, total)`
/// counts bytes; setting `cancel` stops it and removes what was fetched.
pub fn download_audio(video_id: &str, dest: &Path, progress: &mut dyn FnMut(u64, u64), cancel: &AtomicBool) -> Result<(), YtError> {
    let agent: ureq::Agent = ureq::Agent::config_builder().timeout_global(Some(Duration::from_secs(20))).build().into();
    let p = player(&agent, video_id)?;
    let a = p.best_audio().ok_or_else(|| YtError::Changed("no audio stream without a signature".into()))?;
    let total = match a.content_length {
        Some(n) => n,
        None => {
            let head = agent.head(&a.url).header("User-Agent", USER_AGENT).call().map_err(net)?;
            head.headers().get("content-length").and_then(|v| v.to_str().ok()).and_then(|v| v.parse().ok()).ok_or_else(|| YtError::Changed("audio stream has no length".into()))?
        }
    };
    // YouTube throttles one long request; chunks of a few MB through `range=` are served at full speed.
    download_stream(&a.url, total, 4 << 20, dest, progress, cancel)
}

/// Fetches `total` bytes of a googlevideo URL in `chunk`-sized `range=` requests into `dest`.
pub fn download_stream(url: &str, total: u64, chunk: u64, dest: &Path, progress: &mut dyn FnMut(u64, u64), cancel: &AtomicBool) -> Result<(), YtError> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_connect(Some(Duration::from_secs(20)))
        .timeout_per_read(Some(Duration::from_secs(30)))
        .build()
        .into();
    let part = dest.with_extension("part");
    let disk = |e: std::io::Error| YtError::Disk(e.to_string());
    let res = (|| {
        let mut out = File::create(&part).map_err(disk)?;
        let mut done = 0u64;
        let mut buf = vec![0u8; 64 * 1024];
        while done < total {
            let end = (done + chunk).min(total) - 1;
            let mut resp = agent.get(&format!("{url}&range={done}-{end}")).header("User-Agent", USER_AGENT).call().map_err(net)?;
            let mut body = resp.body_mut().with_config().limit(chunk + 1).reader();
            loop {
                if cancel.load(Ordering::SeqCst) {
                    return Err(YtError::Cancelled);
                }
                let n = body.read(&mut buf).map_err(|e| YtError::Network(e.to_string()))?;
                if n == 0 {
                    break;
                }
                out.write_all(&buf[..n]).map_err(disk)?;
                done += n as u64;
                progress(done, total);
            }
            if done <= end {
                return Err(YtError::Network(format!("audio stopped at {done} of {total} bytes")));
            }
        }
        out.flush().map_err(disk)?;
        Ok(())
    })();
    match res {
        Ok(()) => std::fs::rename(&part, dest).map_err(disk),
        Err(e) => {
            let _ = std::fs::remove_file(&part);
            Err(e)
        }
    }
}
