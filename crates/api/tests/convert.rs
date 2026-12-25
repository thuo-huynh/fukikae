//! Local videos the window cannot play: added at once, converted afterwards (ADR 0011).
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::AtomicBool;

use fukikae_api::{import, Api};
use fukikae_media::Ffmpeg;

fn workdir(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("fukikae-api-convert-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    d
}

fn video(dir: &Path, codec: &str) -> PathBuf {
    let out = dir.join(format!("{codec}.mkv"));
    assert!(Command::new("ffmpeg")
        .args(["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=160x90:rate=10:duration=1", "-c:v", codec])
        .arg(&out).status().unwrap().success());
    out
}

fn add(api: &Api, file: &Path, cache: &Path) -> i64 {
    api.add_import(import::prepare(&Ffmpeg::from_path(), &[file.to_path_buf()], cache).unwrap()).unwrap()
}

#[test]
fn an_hevc_video_is_studied_at_once_and_plays_its_copy_once_converted() {
    let dir = workdir("hevc");
    let (cache, ff) = (dir.join("cache"), Ffmpeg::from_path());
    let api = Api::open(&dir.join("data"), None).unwrap();
    let file = video(&dir, "libx265");
    let (first, second) = (add(&api, &file, &cache), add(&api, &file, &cache));

    let files = api.video_files(first).unwrap();
    assert_eq!(files.media, file);
    assert!(files.need_conversion(&ff));
    let copy = files.convert(&ff, &cache, &mut |_, _| {}, &AtomicBool::new(false)).unwrap();
    for id in [first, second] {
        api.set_media_path(id, &copy).unwrap();
        assert!(!api.video_files(id).unwrap().need_conversion(&ff));
    }

    // Two Sources share the copy: it goes with the last one, the learner's file never does.
    api.delete_source(first, &cache).unwrap();
    assert!(copy.exists());
    api.delete_source(second, &cache).unwrap();
    assert!(!copy.exists());
    assert!(file.exists());
}

#[test]
fn a_copy_that_was_cleaned_away_is_made_again() {
    let dir = workdir("gone");
    let (cache, ff) = (dir.join("cache"), Ffmpeg::from_path());
    let api = Api::open(&dir.join("data"), None).unwrap();
    let file = video(&dir, "libx264");
    let id = add(&api, &file, &cache);
    let files = api.video_files(id).unwrap();
    assert_ne!(files.media, file, "an .mkv plays from a remuxed copy");
    assert!(!files.need_conversion(&ff));

    std::fs::remove_file(&files.media).unwrap();
    assert!(files.need_conversion(&ff));
    files.convert(&ff, &cache, &mut |_, _| {}, &AtomicBool::new(false)).unwrap();
    assert!(files.media.exists());

    // Nothing to do when the learner's file is gone too.
    std::fs::remove_file(&files.media).unwrap();
    std::fs::remove_file(&file).unwrap();
    assert!(!files.need_conversion(&ff));
}
