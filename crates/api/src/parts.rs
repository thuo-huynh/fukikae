//! Where the Parts are once they are downloaded (ADR 0015).
//!
//! On Linux (development, tests) ffmpeg and yt-dlp come from PATH and pdfium from
//! `FUKIKAE_PDFIUM`; the registry has nothing to download for them there.
use std::path::{Path, PathBuf};

use fukikae_media::Ffmpeg;
use fukikae_models::Models;

use crate::{Api, ApiError, Result};

/// What the learner calls the Part, for "… is not ready yet".
fn name(id: &str) -> &'static str {
    match id {
        "words" => "bộ tách từ",
        "dictionary" => "từ điển",
        "ytdlp" => "phần lấy phụ đề YouTube",
        "pdf" => "bộ đọc PDF",
        "ffmpeg" => "bộ xử lý video",
        _ => "phần này",
    }
}

pub fn missing(id: &str) -> ApiError {
    ApiError::PartMissing(name(id))
}

/// The folder of UniDic.
pub fn words(models: &Models) -> Option<PathBuf> {
    models.ready("words").map(|d| d.join("lindera-unidic"))
}

/// The built dictionary file.
pub fn dictionary(models: &Models) -> Option<PathBuf> {
    models.ready("dictionary").map(|d| d.join("jmdict.sqlite")).filter(|p| p.exists())
}

pub fn ffmpeg(models: &Models) -> Result<Ffmpeg> {
    if !cfg!(windows) {
        return Ok(Ffmpeg::from_path());
    }
    let bin = ffmpeg_dir(models).ok_or_else(|| missing("ffmpeg"))?;
    Ok(Ffmpeg::new(bin.join("ffmpeg.exe"), bin.join("ffprobe.exe")))
}

/// The folder holding ffmpeg.exe. The archive has one folder named after its version.
pub fn ffmpeg_dir(models: &Models) -> Option<PathBuf> {
    let inside = std::fs::read_dir(models.ready("ffmpeg")?).ok()?;
    inside.flatten().map(|e| e.path().join("bin")).find(|bin| bin.join("ffmpeg.exe").exists())
}

/// yt-dlp as downloaded. The app runs a copy, which yt-dlp can update.
pub fn ytdlp(models: &Models) -> Option<PathBuf> {
    models.ready("ytdlp").map(|d| d.join("yt-dlp.exe")).filter(|p| p.exists())
}

/// The folder holding pdfium.
pub fn pdf(models: &Models) -> Result<PathBuf> {
    if !cfg!(windows) {
        return std::env::var_os("FUKIKAE_PDFIUM").map(PathBuf::from).ok_or_else(|| missing("pdf"));
    }
    models.ready("pdf").map(|d| d.join("bin")).ok_or_else(|| missing("pdf"))
}

/// The work left after a download: JMdict's JSON becomes the dictionary file (a few seconds, once).
/// Does nothing for the other downloads, or when it is done.
pub fn prepare(models: &Models, id: &str) -> Result<()> {
    let Some(dir) = (id == "dictionary").then(|| models.ready(id)).flatten() else { return Ok(()) };
    if dictionary(models).is_some() {
        return Ok(());
    }
    let Some(json) = json_in(&dir) else {
        // Nothing to build from: download it again.
        models.remove(id)?;
        return Err(missing(id));
    };
    fukikae_dict::build(&json, &dir.join("jmdict.sqlite"))?;
    let _ = std::fs::remove_file(json);
    Ok(())
}

fn json_in(dir: &Path) -> Option<PathBuf> {
    std::fs::read_dir(dir).ok()?.flatten().map(|e| e.path()).find(|p| p.extension().is_some_and(|x| x == "json"))
}

impl Api {
    /// Uses the dictionaries that are there. Called again when another one has arrived.
    /// Says whether there was a new one.
    pub fn load_parts(&mut self, models: &Models) -> Result<bool> {
        let before = (self.has_dictionary(), self.has_words());
        if let (false, Some(file)) = (self.has_dictionary(), dictionary(models)) {
            self.load_dictionary(&file)?;
        }
        if let (false, Some(dir)) = (self.has_words(), words(models)) {
            self.load_words(&dir)?;
        }
        Ok(before != (self.has_dictionary(), self.has_words()))
    }
}
