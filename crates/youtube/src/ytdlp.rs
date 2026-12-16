//! The same work done through yt-dlp, which follows YouTube's changes far faster than
//! this crate can (ADR 0009). The app ships `yt-dlp.exe`; these functions only run it.
use std::io::{BufRead, BufReader, Read};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc;
use std::time::Duration;

use serde_json::Value;

use crate::{parse_json3, Captions, Kind, YtError};

/// A yt-dlp executable, and the folder holding ffmpeg when it is not on PATH.
#[derive(Debug, Clone)]
pub struct YtDlp {
    pub exe: PathBuf,
    pub ffmpeg_dir: Option<PathBuf>,
}

/// Which caption tracks of a video to use, read from yt-dlp's info JSON.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Picked {
    pub title: String,
    pub duration_ms: Option<u64>,
    /// Japanese: a manual track first, else YouTube's speech recognition of the original audio.
    pub ja: Option<(Kind, String)>,
    /// Vietnamese, only when it is a real track (YouTube's machine translation is skipped).
    pub vi: Option<String>,
}

/// Picks the caption tracks from `yt-dlp -J` output.
pub fn pick_tracks(info: &str) -> Result<Picked, YtError> {
    let v: Value = serde_json::from_str(info).map_err(|e| YtError::Changed(e.to_string()))?;
    let keys = |field: &str| -> Vec<String> { v[field].as_object().map(|o| o.keys().cloned().collect()).unwrap_or_default() };
    let manual = keys("subtitles");
    let auto = keys("automatic_captions");
    let is_ja = |k: &&String| *k == "ja" || k.starts_with("ja-") && *k != "ja-orig";
    let ja = manual
        .iter()
        .find(|k| *k == "ja")
        .or_else(|| manual.iter().find(is_ja))
        .map(|k| (Kind::Manual, k.clone()))
        .or_else(|| auto.iter().find(|k| *k == "ja-orig").or_else(|| auto.iter().find(|k| *k == "ja")).map(|k| (Kind::Auto, k.clone())));
    let vi = manual.iter().find(|k| *k == "vi" || k.starts_with("vi-")).cloned();
    Ok(Picked {
        title: v["title"].as_str().unwrap_or_default().to_string(),
        duration_ms: v["duration"].as_f64().map(|s| (s * 1000.0) as u64),
        ja,
        vi,
    })
}

/// One yt-dlp progress line, as printed by our `--progress-template`: bytes done and total.
pub fn parse_progress(line: &str) -> Option<(u64, u64)> {
    let mut it = line.strip_prefix("FKP ")?.split_whitespace();
    let done = it.next()?.parse::<f64>().ok()? as u64;
    let total = it.next().and_then(|t| t.parse::<f64>().ok()).or_else(|| it.next().and_then(|t| t.parse::<f64>().ok()))? as u64;
    Some((done, total.max(done)))
}

/// Turns yt-dlp's last `ERROR:` line into an error the app can explain.
pub fn classify(stderr: &str) -> YtError {
    let line = stderr.lines().rev().find(|l| l.starts_with("ERROR:")).or_else(|| stderr.lines().rev().find(|l| !l.trim().is_empty())).unwrap_or("yt-dlp failed");
    let msg = line.trim_start_matches("ERROR:").trim();
    let msg = msg.strip_prefix("[youtube] ").unwrap_or(msg);
    let low = msg.to_lowercase();
    if ["getaddrinfo", "timed out", "connection", "network is unreachable", "name resolution"].iter().any(|s| low.contains(s)) {
        YtError::Network(msg.to_string())
    } else if ["sign in", "not a bot", "unavailable", "private video", "members-only", "age"].iter().any(|s| low.contains(s)) {
        YtError::Unplayable(msg.to_string())
    } else {
        YtError::Changed(msg.to_string())
    }
}

fn watch_url(video_id: &str) -> String {
    format!("https://www.youtube.com/watch?v={video_id}")
}

impl YtDlp {
    fn command(&self) -> Command {
        let mut c = Command::new(&self.exe);
        c.args(["--ignore-config", "--no-playlist", "--no-warnings", "--encoding", "utf-8"]);
        c.env("PYTHONUTF8", "1").env("PYTHONIOENCODING", "utf-8");
        if let Some(d) = &self.ffmpeg_dir {
            c.arg("--ffmpeg-location").arg(d);
        }
        c.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
        no_window(&mut c);
        c
    }

    /// Runs yt-dlp to the end. `on_line` sees each stdout line; `cancel` kills it at once,
    /// without waiting for its pipes (the Windows build runs a child process that holds them).
    fn run(&self, mut cmd: Command, on_line: &mut dyn FnMut(&str), cancel: &AtomicBool) -> Result<String, YtError> {
        let mut child = cmd.spawn().map_err(|e| YtError::Changed(format!("yt-dlp could not start: {e}")))?;
        let stdout = child.stdout.take().expect("piped");
        let mut stderr = child.stderr.take().expect("piped");
        let (tx, rx) = mpsc::channel::<String>();
        std::thread::spawn(move || {
            for line in BufReader::new(stdout).lines() {
                let Ok(line) = line else { break };
                if tx.send(line).is_err() {
                    break;
                }
            }
        });
        let (etx, erx) = mpsc::channel::<String>();
        std::thread::spawn(move || {
            let mut e = String::new();
            let _ = stderr.read_to_string(&mut e);
            let _ = etx.send(e);
        });
        let mut out = String::new();
        loop {
            if cancel.load(Ordering::Relaxed) {
                kill_tree(&mut child);
                return Err(YtError::Cancelled);
            }
            match rx.recv_timeout(Duration::from_millis(150)) {
                Ok(line) => {
                    on_line(&line);
                    out.push_str(&line);
                    out.push('\n');
                }
                Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
            }
        }
        let status = child.wait();
        let err = erx.recv_timeout(Duration::from_secs(5)).unwrap_or_default();
        match status {
            Ok(s) if s.success() => Ok(out),
            _ => Err(classify(&err)),
        }
    }

    /// Updates yt-dlp in place (`-U`), so a fix for a YouTube change reaches the learner.
    pub fn update(&self) -> Result<(), YtError> {
        let mut c = Command::new(&self.exe);
        c.args(["--ignore-config", "-U"]).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::piped());
        no_window(&mut c);
        self.run(c, &mut |_| {}, &AtomicBool::new(false)).map(|_| ())
    }

    /// Title, length and Japanese (and Vietnamese) captions, written to `work` and read back.
    pub fn captions(&self, video_id: &str, work: &Path) -> Result<Captions, YtError> {
        let never = AtomicBool::new(false);
        let mut c = self.command();
        c.args(["-J", "--skip-download", "--", &watch_url(video_id)]);
        let picked = pick_tracks(&self.run(c, &mut |_| {}, &never)?)?;
        let mut captions = Captions { title: picked.title.clone(), duration_ms: picked.duration_ms, ja: None, vi: None };
        let langs: Vec<&str> = picked.ja.iter().map(|(_, l)| l.as_str()).chain(picked.vi.as_deref()).collect();
        if langs.is_empty() {
            return Ok(captions);
        }
        std::fs::create_dir_all(work).map_err(|e| YtError::Disk(e.to_string()))?;
        let mut c = self.command();
        c.args(["--skip-download", "--write-subs", "--sub-format", "json3", "--sub-langs", &langs.join(",")]);
        if matches!(picked.ja, Some((Kind::Auto, _))) {
            c.arg("--write-auto-subs");
        }
        c.arg("-o").arg(work.join(format!("{video_id}.%(ext)s"))).args(["--", &watch_url(video_id)]);
        // A caption YouTube refuses leaves the video without it, like the built-in path.
        let fetched = self.run(c, &mut |_| {}, &never);
        let read = |lang: &str| -> Option<Vec<fukikae_core::subtitle::Cue>> {
            let p = work.join(format!("{video_id}.{lang}.json3"));
            let body = std::fs::read_to_string(&p).ok();
            let _ = std::fs::remove_file(&p);
            body.and_then(|b| parse_json3(&b).ok()).filter(|c| !c.is_empty())
        };
        if let Some((kind, lang)) = &picked.ja {
            captions.ja = read(lang).map(|c| (*kind, c));
        }
        captions.vi = picked.vi.as_deref().and_then(read);
        if captions.ja.is_none()
            && let Err(e @ (YtError::Network(_) | YtError::Unplayable(_))) = fetched
        {
            return Err(e);
        }
        Ok(captions)
    }

    /// Downloads the audio stream only (never the video) into `dir`, returning the file.
    /// `progress(done, total)` counts bytes; setting `cancel` stops it and removes the part.
    pub fn audio(&self, video_id: &str, dir: &Path, progress: &mut dyn FnMut(u64, u64), cancel: &AtomicBool) -> Result<PathBuf, YtError> {
        std::fs::create_dir_all(dir).map_err(|e| YtError::Disk(e.to_string()))?;
        clear(dir, video_id);
        let mut c = self.command();
        c.args(["-f", "ba[ext=m4a]/ba", "--newline", "--progress-template"])
            .arg("download:FKP %(progress.downloaded_bytes)s %(progress.total_bytes)s %(progress.total_bytes_estimate)s")
            .arg("-o")
            .arg(dir.join(format!("{video_id}.%(ext)s")))
            .args(["--", &watch_url(video_id)]);
        let res = self.run(
            c,
            &mut |l| {
                if let Some((d, t)) = parse_progress(l) {
                    progress(d, t);
                }
            },
            cancel,
        );
        if let Err(e) = res {
            clear(dir, video_id);
            return Err(e);
        }
        let file = std::fs::read_dir(dir)
            .map_err(|e| YtError::Disk(e.to_string()))?
            .flatten()
            .map(|e| e.path())
            .find(|p| finished(p, video_id))
            .ok_or_else(|| YtError::Changed("yt-dlp wrote no audio file".into()))?;
        let len = std::fs::metadata(&file).map(|m| m.len()).unwrap_or(0);
        progress(len, len);
        Ok(file)
    }
}

fn finished(p: &Path, video_id: &str) -> bool {
    let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("");
    name.starts_with(&format!("{video_id}.")) && !name.ends_with(".part") && !name.ends_with(".ytdl") && !name.contains(".part-")
}

/// Removes every file yt-dlp left for this video, finished or not.
fn clear(dir: &Path, video_id: &str) {
    if let Ok(rd) = std::fs::read_dir(dir) {
        for p in rd.flatten().map(|e| e.path()) {
            if p.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.starts_with(&format!("{video_id}."))) {
                let _ = std::fs::remove_file(p);
            }
        }
    }
}

/// Stops yt-dlp and, on Windows, the child process its one-file build starts.
fn kill_tree(child: &mut Child) {
    #[cfg(windows)]
    {
        let mut c = Command::new("taskkill");
        c.args(["/T", "/F", "/PID", &child.id().to_string()]).stdout(Stdio::null()).stderr(Stdio::null());
        no_window(&mut c);
        let _ = c.status();
    }
    let _ = child.kill();
    let _ = child.wait();
}

/// The app has no console; without this every yt-dlp run flashes a console window.
fn no_window(_cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        _cmd.creation_flags(CREATE_NO_WINDOW);
    }
}
