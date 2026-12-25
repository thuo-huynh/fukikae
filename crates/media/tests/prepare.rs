//! Uses the system ffmpeg/ffprobe to make small fixture files.
use fukikae_media::{Ffmpeg, MediaError, Playback};
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::AtomicBool;

fn workdir(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("fukikae-media-{name}-{}", std::process::id()));
    std::fs::create_dir_all(&d).unwrap();
    d
}

/// 2 s H.264 + AAC .mkv with one Japanese SRT subtitle stream.
fn mkv_with_subs(dir: &Path) -> PathBuf {
    let srt = dir.join("ja.srt");
    std::fs::write(&srt, "1\n00:00:00,500 --> 00:00:01,500\n庭がとても静かです。\n").unwrap();
    let out = dir.join("clip.mkv");
    let ok = Command::new("ffmpeg")
        .args(["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=160x90:rate=10:duration=2",
               "-f", "lavfi", "-i", "sine=frequency=440:duration=2", "-i"])
        .arg(&srt)
        .args(["-map", "0:v", "-map", "1:a", "-map", "2:s", "-c:v", "libx264", "-c:a", "aac", "-c:s", "srt",
               "-metadata:s:s:0", "language=jpn"])
        .arg(&out)
        .status().unwrap().success();
    assert!(ok);
    out
}

#[test]
fn an_mkv_is_remuxed_to_mp4_without_reencoding_and_its_subtitles_come_out_as_srt() {
    let dir = workdir("mkv");
    let input = mkv_with_subs(&dir);
    let ff = Ffmpeg::from_path();

    let info = ff.probe(&input).unwrap();
    assert_eq!(info.playback(), Playback::Remux);
    assert_eq!(info.subtitles.len(), 1);
    assert_eq!(info.subtitles[0].language.as_deref(), Some("jpn"));

    let mp4 = ff.make_playable(&input, &dir.join("cache")).unwrap();
    assert_eq!(mp4.extension().unwrap(), "mp4");
    assert_eq!(ff.probe(&mp4).unwrap().playback(), Playback::Direct);

    let srt = ff.extract_subtitle(&input, info.subtitles[0].index).unwrap();
    assert!(srt.contains("庭がとても静かです。"), "{srt}");
    assert!(srt.contains("00:00:00,500 --> 00:00:01,500"), "{srt}");
}

#[test]
fn an_audio_only_file_becomes_playable_too() {
    let dir = workdir("audio");
    let flac = dir.join("talk.flac");
    assert!(Command::new("ffmpeg").args(["-y", "-loglevel", "error", "-f", "lavfi", "-i", "sine=duration=1"]).arg(&flac).status().unwrap().success());
    let ff = Ffmpeg::from_path();
    let out = ff.make_playable(&flac, &dir.join("cache")).unwrap();
    assert_eq!(ff.probe(&out).unwrap().playback(), Playback::Direct);
}

#[test]
fn same_file_names_in_different_folders_get_separate_cache_copies() {
    let dir = workdir("names");
    let (a, b) = (dir.join("a"), dir.join("b"));
    std::fs::create_dir_all(&a).unwrap();
    std::fs::create_dir_all(&b).unwrap();
    let ma = mkv_with_subs(&a);
    let mb = mkv_with_subs(&b);
    let ff = Ffmpeg::from_path();
    let cache = dir.join("cache");
    assert_ne!(ff.make_playable(&ma, &cache).unwrap(), ff.make_playable(&mb, &cache).unwrap());
}

/// 2 s 10-bit HEVC + AC-3 .mkv with odd-looking 2.39:1 sizes, like many film files.
fn hevc(dir: &Path, seconds: u32) -> PathBuf {
    let out = dir.join("film.mkv");
    assert!(Command::new("ffmpeg")
        .args(["-y", "-loglevel", "error", "-f", "lavfi", "-i", &format!("testsrc=size=320x134:rate=24:duration={seconds}"),
               "-f", "lavfi", "-i", &format!("sine=frequency=440:duration={seconds}"),
               "-c:v", "libx265", "-x265-params", "log-level=none", "-preset", "ultrafast", "-pix_fmt", "yuv420p10le", "-c:a", "ac3"])
        .arg(&out).status().unwrap().success());
    out
}

#[test]
fn an_hevc_video_is_converted_to_h264_with_progress_and_reused() {
    let dir = workdir("hevc");
    let input = hevc(&dir, 2);
    let ff = Ffmpeg::from_path();
    assert_eq!(ff.probe(&input).unwrap().playback(), Playback::Convert);
    assert_eq!(ff.make_playable(&input, &dir.join("cache")).unwrap(), input, "importing does not wait for it");

    let mut seen = Vec::new();
    let out = ff.convert(&input, &dir.join("cache"), &mut |d, t| seen.push((d, t)), &AtomicBool::new(false)).unwrap();
    let info = ff.probe(&out).unwrap();
    assert_eq!(info.playback(), Playback::Direct);
    assert_eq!(info.video_codec.as_deref(), Some("h264"));
    assert!(info.duration_ms.unwrap().abs_diff(2_000) < 150, "{:?}", info.duration_ms);
    assert!(seen.iter().all(|&(d, t)| t >= 2_000 && d <= t) && seen.last().unwrap().0 > 1_500, "{seen:?}");

    seen.clear();
    assert_eq!(ff.convert(&input, &dir.join("cache"), &mut |d, t| seen.push((d, t)), &AtomicBool::new(false)).unwrap(), out);
    assert!(seen.is_empty(), "the finished copy is reused");
}

#[test]
fn a_stopped_conversion_leaves_nothing_behind() {
    let dir = workdir("hevc-stop");
    let input = hevc(&dir, 2);
    let cache = dir.join("cache");
    let res = Ffmpeg::from_path().convert(&input, &cache, &mut |_, _| {}, &AtomicBool::new(true));
    assert!(matches!(res, Err(MediaError::Cancelled)));
    assert_eq!(std::fs::read_dir(&cache).unwrap().count(), 0);
}
