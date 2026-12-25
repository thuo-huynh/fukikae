//! Cover pictures of the library: one frame of a local video, or YouTube's own thumbnail. They
//! are a cache: made after the Source is added, made again when missing, never in a backup.
use std::path::{Path, PathBuf};

use fukikae_media::Ffmpeg;
use fukikae_store::SourceKind;

use crate::{Api, ApiError, Result};

enum From {
    Video(PathBuf),
    Youtube(String),
}

/// One cover still to be made. Making it needs no database, so the window stays free.
pub struct CoverJob {
    pub source_id: i64,
    from: From,
    to: PathBuf,
}

impl CoverJob {
    pub fn make(&self, ffmpeg: &Ffmpeg) -> Result<()> {
        let io = |e: std::io::Error| ApiError::File { path: self.to.display().to_string(), reason: e.to_string() };
        std::fs::create_dir_all(self.to.parent().expect("has a folder")).map_err(io)?;
        // Finished under another name first, so the window never shows half a picture.
        let part = self.to.with_extension("part.jpg");
        let made = match &self.from {
            From::Video(file) => ffmpeg.frame(file, &part).map_err(|e| ApiError::Media(e.to_string())),
            From::Youtube(id) => fukikae_youtube::thumbnail(id)
                .map_err(|e| ApiError::Media(e.to_string()))
                .and_then(|bytes| std::fs::write(&part, bytes).map_err(io)),
        };
        let done = made.and_then(|()| std::fs::rename(&part, &self.to).map_err(io));
        if done.is_err() {
            let _ = std::fs::remove_file(&part);
        }
        done
    }
}

impl Api {
    /// Keeps covers in `dir`, a cache folder.
    pub fn with_covers(mut self, dir: PathBuf) -> Self {
        self.covers = dir;
        self
    }

    /// Named after the Source and what it was made from: numbers are used again after a delete
    /// and mean other Sources after a restore.
    pub(crate) fn cover_file(&self, source_id: i64, origin: &str) -> PathBuf {
        let hash = origin.bytes().fold(0xcbf29ce484222325u64, |h, b| (h ^ u64::from(b)).wrapping_mul(0x100000001b3));
        self.covers.join(format!("{source_id}-{hash:016x}.jpg"))
    }

    /// The cover of a Source if it is there already.
    pub(crate) fn cover(&self, source_id: i64, origin: &str) -> Option<String> {
        let file = self.cover_file(source_id, origin);
        file.exists().then(|| file.display().to_string())
    }

    /// Sources that should have a picture and do not. Newest studied first.
    pub fn missing_covers(&self) -> Result<Vec<CoverJob>> {
        let mut jobs = vec![];
        for item in self.store.library()? {
            let from = match item.kind {
                SourceKind::LocalVideo => From::Video(item.origin_uri.clone().into()),
                SourceKind::Youtube => From::Youtube(item.origin_uri.clone()),
                SourceKind::Pdf | SourceKind::Text => continue,
            };
            let to = self.cover_file(item.id, &item.origin_uri);
            if !to.exists() {
                jobs.push(CoverJob { source_id: item.id, from, to });
            }
        }
        Ok(jobs)
    }

    /// "#RRGGBB", the main colour of a Source's cover. `None` without a cover or without colour in it.
    pub fn cover_color(&self, source_id: i64, ffmpeg: &Ffmpeg) -> Result<Option<String>> {
        let src = self.store.source(source_id)?;
        let Some(cover) = self.cover(source_id, &src.origin_uri) else { return Ok(None) };
        let pixels = ffmpeg.pixels(Path::new(&cover), 48, 27).map_err(|e| ApiError::Media(e.to_string()))?;
        Ok(fukikae_core::color::main_color(&pixels).map(|[r, g, b]| format!("#{r:02X}{g:02X}{b:02X}")))
    }
}
