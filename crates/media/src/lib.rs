//! ffmpeg/ffprobe wrapper: probe, make a file playable in WebView2, extract subtitles.
//!
//! The app ships ffmpeg as a Tauri sidecar and builds [`Ffmpeg`] with its paths.
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};

use serde::Deserialize;

#[derive(Debug, thiserror::Error)]
pub enum MediaError {
    #[error("could not run {0}: {1}")]
    Spawn(&'static str, std::io::Error),
    #[error("{tool} failed: {stderr}")]
    Failed { tool: &'static str, stderr: String },
    #[error(transparent)]
    Json(#[from] serde_json::Error),
    #[error(transparent)]
    Io(#[from] std::io::Error),
    #[error("stopped")]
    Cancelled,
    #[error("this ffmpeg has no H.264 encoder")]
    NoEncoder,
}
pub type Result<T> = std::result::Result<T, MediaError>;

/// What it takes to play a file in WebView2.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Playback {
    /// Plays as is.
    Direct,
    /// Codecs are fine, the container is not: copy streams into .mp4.
    Remux,
    /// Copy video, re-encode audio to AAC, into .mp4.
    TranscodeAudio,
    /// The video codec itself cannot play (HEVC, MPEG-4 Part 2): re-encode it to H.264
    /// with [`Ffmpeg::convert`], which takes minutes (ADR 0011).
    Convert,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SubtitleStream {
    /// ffmpeg stream index.
    pub index: u32,
    pub language: Option<String>,
    pub codec: String,
}

#[derive(Debug, Clone)]
pub struct MediaInfo {
    pub format: String,
    pub video_codec: Option<String>,
    pub audio_codec: Option<String>,
    pub duration_ms: Option<u64>,
    pub subtitles: Vec<SubtitleStream>,
}

const PLAYABLE_VIDEO: &[&str] = &["h264", "vp8", "vp9", "av1"];
const PLAYABLE_AUDIO: &[&str] = &["aac", "mp3", "opus", "vorbis"];

impl MediaInfo {
    pub fn playback(&self) -> Playback {
        let audio_ok = self.audio_codec.as_deref().is_none_or(|a| PLAYABLE_AUDIO.contains(&a));
        // ffprobe reports mp4/mov as "mov,mp4,m4a,3gp,3g2,mj2", and both .mkv and .webm as
        // "matroska,webm", so a Matroska file plays directly only with WebM codecs.
        let mp4 = self.format.contains("mp4");
        let webm = self.format.contains("webm")
            && self.video_codec.as_deref().is_none_or(|v| ["vp8", "vp9", "av1"].contains(&v))
            && self.audio_codec.as_deref().is_none_or(|a| ["opus", "vorbis"].contains(&a));
        let video_ok = self.video_codec.as_deref().is_none_or(|v| PLAYABLE_VIDEO.contains(&v));
        if !video_ok {
            Playback::Convert
        } else if (mp4 || webm) && audio_ok {
            Playback::Direct
        } else if audio_ok {
            Playback::Remux
        } else {
            Playback::TranscodeAudio
        }
    }
}

#[derive(Debug, Clone)]
pub struct Ffmpeg {
    ffmpeg: PathBuf,
    ffprobe: PathBuf,
}

#[derive(Deserialize)]
struct Probe {
    format: ProbeFormat,
    streams: Vec<ProbeStream>,
}

#[derive(Deserialize)]
struct ProbeFormat {
    format_name: String,
    duration: Option<String>,
}

#[derive(Deserialize)]
struct ProbeStream {
    index: u32,
    codec_type: String,
    codec_name: Option<String>,
    #[serde(default)]
    tags: std::collections::HashMap<String, String>,
}

impl Ffmpeg {
    /// Uses `ffmpeg` and `ffprobe` from PATH (development and tests).
    pub fn from_path() -> Self {
        Ffmpeg { ffmpeg: "ffmpeg".into(), ffprobe: "ffprobe".into() }
    }

    pub fn new(ffmpeg: PathBuf, ffprobe: PathBuf) -> Self {
        Ffmpeg { ffmpeg, ffprobe }
    }

    pub fn probe(&self, input: &Path) -> Result<MediaInfo> {
        let out = run(
            "ffprobe",
            Command::new(&self.ffprobe)
                .args(["-v", "error", "-print_format", "json", "-show_format", "-show_streams"])
                .arg(input),
        )?;
        let p: Probe = serde_json::from_slice(&out)?;
        let codec = |kind: &str| p.streams.iter().find(|s| s.codec_type == kind).and_then(|s| s.codec_name.clone());
        Ok(MediaInfo {
            format: p.format.format_name,
            video_codec: codec("video"),
            audio_codec: codec("audio"),
            duration_ms: p.format.duration.and_then(|d| d.parse::<f64>().ok()).map(|s| (s * 1000.0) as u64),
            subtitles: p
                .streams
                .iter()
                .filter(|s| s.codec_type == "subtitle")
                .map(|s| SubtitleStream {
                    index: s.index,
                    language: s.tags.get("language").cloned(),
                    codec: s.codec_name.clone().unwrap_or_default(),
                })
                .collect(),
        })
    }

    /// Returns a path WebView2 can play without re-encoding the video: the input itself, or an
    /// .mp4 in `cache_dir`. A video that needs [`Ffmpeg::convert`] is returned as it is.
    pub fn make_playable(&self, input: &Path, cache_dir: &Path) -> Result<PathBuf> {
        let info = self.probe(input)?;
        let audio = match info.playback() {
            Playback::Direct | Playback::Convert => return Ok(input.to_path_buf()),
            Playback::Remux => "copy",
            Playback::TranscodeAudio => "aac",
        };
        std::fs::create_dir_all(cache_dir)?;
        let out = cache_dir.join(cache_name(input));
        let mut cmd = Command::new(&self.ffmpeg);
        cmd.args(["-y", "-v", "error", "-i"]).arg(input);
        if info.video_codec.is_some() {
            cmd.args(["-map", "0:v:0", "-c:v", "copy"]);
        }
        cmd.args(["-map", "0:a:0?", "-c:a", audio, "-movflags", "+faststart"]).arg(&out);
        run("ffmpeg", &mut cmd)?;
        Ok(out)
    }

    /// One frame as a small .jpg, for a cover: the most typical of a few seconds, a little way
    /// in, so it is not a black opening.
    pub fn frame(&self, input: &Path, to: &Path) -> Result<()> {
        let at = self.probe(input)?.duration_ms.unwrap_or(0) as f64 / 1000.0 * 0.12;
        let mut cmd = Command::new(&self.ffmpeg);
        cmd.args(["-y", "-v", "error", "-ss", &format!("{:.2}", at.min(120.0)), "-i"]).arg(input);
        cmd.args(["-map", "0:v:0", "-frames:v", "1", "-vf", "thumbnail=60,scale=640:-2", "-q:v", "4"]).arg(to);
        run("ffmpeg", &mut cmd)?;
        // ffmpeg calls it a success when there was nothing to write.
        std::fs::metadata(to)?;
        Ok(())
    }

    /// A picture shrunk to `width` x `height`, as RGB bytes.
    pub fn pixels(&self, picture: &Path, width: u32, height: u32) -> Result<Vec<u8>> {
        let mut cmd = Command::new(&self.ffmpeg);
        cmd.args(["-v", "error", "-i"]).arg(picture);
        cmd.args(["-vf", &format!("scale={width}:{height}"), "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"]);
        run("ffmpeg", &mut cmd)
    }

    /// One embedded text subtitle stream as SRT text. Keeps the file's own timestamps
    /// (`-copyts`) so cues line up with the video even when audio starts early.
    pub fn extract_subtitle(&self, input: &Path, stream_index: u32) -> Result<String> {
        let out = run(
            "ffmpeg",
            Command::new(&self.ffmpeg)
                .args(["-v", "error", "-copyts", "-i"])
                .arg(input)
                .args(["-map", &format!("0:{stream_index}"), "-f", "srt", "-"]),
        )?;
        Ok(String::from_utf8_lossy(&out).into_owned())
    }
}

impl Ffmpeg {
    /// Re-encodes the video to H.264 (at most 1080p) into an .mp4 in `cache_dir` and returns it.
    /// `progress` gets `(done, total)` milliseconds. Setting `cancel` stops ffmpeg and leaves
    /// nothing behind. A finished copy newer than the input is reused.
    pub fn convert(&self, input: &Path, cache_dir: &Path, progress: &mut dyn FnMut(u64, u64), cancel: &AtomicBool) -> Result<PathBuf> {
        use std::io::{BufRead, BufReader, Read};
        let out = cache_dir.join(cache_name(input));
        let modified = |p: &Path| std::fs::metadata(p).and_then(|m| m.modified()).ok();
        if modified(&out).is_some_and(|o| modified(input).is_some_and(|i| o >= i)) {
            return Ok(out);
        }
        let info = self.probe(input)?;
        let total = info.duration_ms.unwrap_or(0);
        let encoder = self.h264_encoder()?;
        std::fs::create_dir_all(cache_dir)?;
        let part = out.with_extension("part.mp4");
        let mut cmd = Command::new(&self.ffmpeg);
        cmd.args(["-y", "-v", "error", "-nostats", "-progress", "pipe:1", "-i"])
            .arg(input)
            .args(["-map", "0:v:0", "-map", "0:a:0?"])
            // Even sizes and 8-bit 4:2:0, which every H.264 decoder takes.
            .args(["-vf", "scale=w=-2:h='trunc(min(1080,ih)/2)*2',format=yuv420p"])
            .args(["-c:v", encoder, "-b:v", "5M", "-maxrate", "8M", "-bufsize", "10M"])
            .args(["-c:a", if info.audio_codec.as_deref() == Some("aac") { "copy" } else { "aac" }])
            .args(["-movflags", "+faststart"])
            .arg(&part)
            .stdin(std::process::Stdio::null())
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped());
        no_window(&mut cmd);
        let mut child = cmd.spawn().map_err(|e| MediaError::Spawn("ffmpeg", e))?;
        let stdout = child.stdout.take().expect("piped stdout");
        let mut stderr = child.stderr.take().expect("piped stderr");
        let errors = std::thread::spawn(move || {
            let mut s = String::new();
            let _ = stderr.read_to_string(&mut s);
            s
        });
        // ffmpeg reports about twice a second, which is also how often a stop is noticed.
        for line in BufReader::new(stdout).lines().map_while(|l| l.ok()) {
            if cancel.load(Ordering::SeqCst) {
                let _ = child.kill();
                break;
            }
            if let Some(us) = line.strip_prefix("out_time_us=").and_then(|v| v.trim().parse::<u64>().ok()) {
                progress((us / 1000).min(total), total);
            }
        }
        let status = child.wait()?;
        let stderr = errors.join().unwrap_or_default();
        if cancel.load(Ordering::SeqCst) || !status.success() {
            let _ = std::fs::remove_file(&part);
            return Err(if cancel.load(Ordering::SeqCst) {
                MediaError::Cancelled
            } else {
                MediaError::Failed { tool: "ffmpeg", stderr: stderr.trim().to_string() }
            });
        }
        std::fs::rename(&part, &out)?;
        Ok(out)
    }

    /// The bundled LGPL ffmpeg has Cisco's OpenH264; a system ffmpeg usually has x264.
    fn h264_encoder(&self) -> Result<&'static str> {
        let out = run("ffmpeg", Command::new(&self.ffmpeg).args(["-hide_banner", "-v", "error", "-encoders"]))?;
        let list = String::from_utf8_lossy(&out);
        ["libopenh264", "libx264", "h264_mf"]
            .into_iter()
            .find(|e| list.split_whitespace().any(|w| w == *e))
            .ok_or(MediaError::NoEncoder)
    }

    /// The first audio stream as 16 kHz mono f32 samples, what the speech Model reads.
    /// Read from ffmpeg as it decodes, so a long film is not held twice in memory.
    pub fn speech_audio(&self, input: &Path) -> Result<Vec<f32>> {
        use std::io::Read;
        let mut cmd = Command::new(&self.ffmpeg);
        cmd.args(["-v", "error", "-i"])
            .arg(input)
            .args(["-map", "0:a:0", "-ac", "1", "-ar", "16000", "-f", "f32le", "-"])
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped());
        no_window(&mut cmd);
        let mut child = cmd.spawn().map_err(|e| MediaError::Spawn("ffmpeg", e))?;
        let mut stdout = child.stdout.take().expect("piped stdout");
        let mut stderr = child.stderr.take().expect("piped stderr");
        let errors = std::thread::spawn(move || {
            let mut s = String::new();
            let _ = stderr.read_to_string(&mut s);
            s
        });
        let mut samples = Vec::new();
        let mut buf = vec![0u8; 1 << 16];
        let mut carry = 0usize;
        loop {
            let n = stdout.read(&mut buf[carry..])?;
            if n == 0 {
                break;
            }
            let have = carry + n;
            let whole = have - have % 4;
            samples.extend(buf[..whole].as_chunks::<4>().0.iter().map(|b| f32::from_le_bytes(*b)));
            buf.copy_within(whole..have, 0);
            carry = have - whole;
        }
        let status = child.wait()?;
        let stderr = errors.join().unwrap_or_default();
        if !status.success() {
            return Err(MediaError::Failed { tool: "ffmpeg", stderr: stderr.trim().to_string() });
        }
        Ok(samples)
    }
}

/// Cache file name unique to the input's full path (FNV-1a), keeping the stem readable.
/// The `.fk.mp4` suffix keeps it from ever equalling an input file name.
fn cache_name(input: &Path) -> String {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in input.to_string_lossy().as_bytes() {
        h ^= *b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    let stem = input.file_stem().and_then(|s| s.to_str()).unwrap_or("video");
    format!("{stem}-{h:016x}.fk.mp4")
}

/// The app has no console; without this every ffmpeg call flashes a console window.
fn no_window(_cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        _cmd.creation_flags(CREATE_NO_WINDOW);
    }
}

fn run(tool: &'static str, cmd: &mut Command) -> Result<Vec<u8>> {
    no_window(cmd);
    let out = cmd.output().map_err(|e| MediaError::Spawn(tool, e))?;
    if !out.status.success() {
        return Err(MediaError::Failed { tool, stderr: String::from_utf8_lossy(&out.stderr).trim().to_string() });
    }
    Ok(out.stdout)
}
