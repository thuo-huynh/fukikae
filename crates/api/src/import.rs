//! Bringing in a local video with subtitle files (spec 5.1). [`prepare`] does the slow file and
//! ffmpeg work without touching the database; [`store`] writes the result in one go.
use std::path::{Path, PathBuf};

use fukikae_core::align::pair_by_overlap;
use fukikae_core::language::{detect, Lang};
use fukikae_core::subtitle::{self, Cue, Format};
use fukikae_media::{Ffmpeg, MediaError};
use fukikae_store::{NewSource, SourceKind, Store, TrackOrigin};

use crate::{ApiError, Result};

pub const VIDEO_EXTS: &[&str] = &["mp4", "mkv", "webm", "mov"];
pub const SUBTITLE_EXTS: &[&str] = &["srt", "ass", "ssa", "vtt"];

#[derive(Debug)]
pub struct PreparedTrack {
    pub lang: Lang,
    pub origin: TrackOrigin,
    pub cues: Vec<Cue>,
}

#[derive(Debug)]
pub struct Prepared {
    pub title: String,
    pub origin_uri: String,
    pub media_path: PathBuf,
    pub duration_ms: Option<u64>,
    /// Embedded first, then files, so a file the learner picked wins (newest Track is studied).
    pub tracks: Vec<PreparedTrack>,
}

fn ext(p: &Path) -> String {
    p.extension().and_then(|e| e.to_str()).unwrap_or("").to_ascii_lowercase()
}

fn media_err(e: MediaError) -> ApiError {
    match e {
        MediaError::UnsupportedVideo(codec) => ApiError::UnsupportedVideo(codec),
        e => ApiError::Media(e.to_string()),
    }
}

/// Reads a subtitle file as UTF-8 or UTF-16 (with BOM); anything else is decoded lossily.
fn read_text(path: &Path) -> Result<String> {
    let bytes = std::fs::read(path).map_err(|e| ApiError::File { path: path.display().to_string(), reason: e.to_string() })?;
    let utf16 = |le: bool| {
        let units: Vec<u16> = bytes[2..].as_chunks::<2>().0.iter().map(|c| if le { u16::from_le_bytes(*c) } else { u16::from_be_bytes(*c) }).collect();
        String::from_utf16_lossy(&units)
    };
    Ok(match bytes.as_slice() {
        [0xFF, 0xFE, ..] => utf16(true),
        [0xFE, 0xFF, ..] => utf16(false),
        _ => String::from_utf8_lossy(&bytes).into_owned(),
    })
}

fn track(text: &str, format: Format, origin: TrackOrigin) -> Option<PreparedTrack> {
    let cues = subtitle::parse(text, format).ok()?;
    let joined: String = cues.iter().map(|c| c.text.as_str()).collect::<Vec<_>>().join("\n");
    Some(PreparedTrack { lang: detect(&joined)?, origin, cues })
}

/// Japanese and Vietnamese Tracks from the subtitle files among `files`; other files and languages are skipped.
pub fn subtitle_tracks(files: &[PathBuf]) -> Result<Vec<PreparedTrack>> {
    let mut tracks = Vec::new();
    for f in files.iter().filter(|f| SUBTITLE_EXTS.contains(&ext(f).as_str())) {
        let format = match ext(f).as_str() {
            "srt" => Format::Srt,
            "vtt" => Format::Vtt,
            _ => Format::Ass,
        };
        tracks.extend(track(&read_text(f)?, format, TrackOrigin::File));
    }
    Ok(tracks)
}

/// Probes and, if needed, remuxes the video into `cache_dir`, and reads every subtitle
/// (embedded streams and picked files) whose language is Japanese or Vietnamese.
pub fn prepare(ffmpeg: &Ffmpeg, files: &[PathBuf], cache_dir: &Path) -> Result<Prepared> {
    let videos: Vec<_> = files.iter().filter(|f| VIDEO_EXTS.contains(&ext(f).as_str())).collect();
    let video = match videos.as_slice() {
        [] => return Err(ApiError::NoVideo),
        [v] => *v,
        _ => return Err(ApiError::TooManyVideos),
    };
    let info = ffmpeg.probe(video).map_err(media_err)?;
    let mut tracks = Vec::new();
    for s in &info.subtitles {
        // Bitmap streams (PGS, VobSub) cannot become text; skip them.
        if let Ok(srt) = ffmpeg.extract_subtitle(video, s.index) {
            tracks.extend(track(&srt, Format::Srt, TrackOrigin::Embedded));
        }
    }
    tracks.extend(subtitle_tracks(files)?);
    if !tracks.iter().any(|t| t.lang == Lang::Ja) {
        return Err(ApiError::NoJapaneseSubtitles);
    }
    let media_path = ffmpeg.make_playable(video, cache_dir).map_err(media_err)?;
    Ok(Prepared {
        title: video.file_stem().and_then(|s| s.to_str()).unwrap_or("Video").to_string(),
        origin_uri: video.display().to_string(),
        media_path,
        duration_ms: info.duration_ms,
        tracks,
    })
}

/// Adds the Source with its Tracks and pairs the newest Japanese and Vietnamese Tracks.
/// On failure nothing is left in the Library.
pub fn store(store: &Store, p: Prepared) -> Result<i64> {
    let id = store.add_source(&NewSource {
        kind: SourceKind::LocalVideo,
        title: p.title.clone(),
        origin_uri: p.origin_uri.clone(),
        media_path: Some(p.media_path.display().to_string()),
        duration_ms: p.duration_ms,
    })?;
    match add_tracks(store, id, &p.tracks) {
        Ok(()) => Ok(id),
        Err(e) => {
            let _ = store.delete_source(id);
            Err(e)
        }
    }
}

fn add_tracks(store: &Store, id: i64, tracks: &[PreparedTrack]) -> Result<()> {
    let mut ja = None;
    let mut vi = None;
    for t in tracks {
        let track_id = store.add_track(id, t.lang, t.origin, &t.cues)?;
        match t.lang {
            Lang::Ja => ja = Some((track_id, &t.cues)),
            Lang::Vi => vi = Some((track_id, &t.cues)),
        }
    }
    if let (Some((j, jc)), Some((v, vc))) = (ja, vi) {
        store.pair_tracks(j, v, &pair_by_overlap(jc, vc))?;
    }
    Ok(())
}
