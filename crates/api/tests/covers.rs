//! Cover pictures: made from the video or the link, kept in the cache, gone with the Source.
use std::path::{Path, PathBuf};
use std::process::Command;

use fukikae_api::{import, Api};
use fukikae_media::Ffmpeg;

fn workdir(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("fukikae-api-covers-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    d
}

fn open(dir: &Path) -> Api {
    Api::open(&dir.join("data"), None).unwrap().with_covers(dir.join("covers"))
}

/// Three seconds of one plain colour.
fn video(dir: &Path, color: &str) -> PathBuf {
    let out = dir.join(format!("{color}.mp4"));
    assert!(Command::new("ffmpeg")
        .args(["-y", "-loglevel", "error", "-f", "lavfi", "-i", &format!("color={color}:size=320x180:rate=10:duration=3"), "-pix_fmt", "yuv420p"])
        .arg(&out).status().unwrap().success());
    out
}

fn add(api: &Api, file: &Path, cache: &Path) -> i64 {
    api.add_import(import::prepare(&Ffmpeg::from_path(), &[file.to_path_buf()], cache).unwrap()).unwrap()
}

#[test]
fn a_local_video_gets_a_frame_as_cover_and_loses_it_when_deleted() {
    let dir = workdir("frame");
    let api = open(&dir);
    let id = add(&api, &video(&dir, "orange"), &dir.join("media"));
    assert_eq!(api.library().unwrap()[0].cover, None);

    let jobs = api.missing_covers().unwrap();
    assert_eq!(jobs.iter().map(|j| j.source_id).collect::<Vec<_>>(), [id]);
    jobs[0].make(&Ffmpeg::from_path()).unwrap();

    let cover = PathBuf::from(api.library().unwrap()[0].cover.clone().expect("a cover"));
    assert!(cover.starts_with(dir.join("covers")) && cover.exists());
    assert!(api.missing_covers().unwrap().is_empty());

    api.delete_source(id, &dir.join("media")).unwrap();
    assert!(!cover.exists());
}

#[test]
fn a_video_that_gives_no_frame_stays_in_the_library_without_a_cover() {
    let dir = workdir("broken");
    let api = open(&dir);
    let file = video(&dir, "blue");
    add(&api, &file, &dir.join("media"));
    std::fs::remove_file(&file).unwrap();
    assert!(api.missing_covers().unwrap()[0].make(&Ffmpeg::from_path()).is_err());
    let library = api.library().unwrap();
    assert_eq!((library.len(), library[0].cover.as_ref()), (1, None));
}

#[test]
fn text_needs_no_picture() {
    let dir = workdir("text");
    let api = open(&dir);
    api.add_text("メモ", "今日は寒いです。").unwrap();
    assert!(api.missing_covers().unwrap().is_empty());
    assert_eq!(api.library().unwrap()[0].cover, None);
}

#[test]
fn a_cover_does_not_come_back_for_another_source_with_the_same_number() {
    // SQLite gives the number of a deleted Source to the next one, and a backup has its own numbers.
    let dir = workdir("reuse");
    let api = open(&dir);
    let first = add(&api, &video(&dir, "orange"), &dir.join("media"));
    api.missing_covers().unwrap()[0].make(&Ffmpeg::from_path()).unwrap();
    let old = PathBuf::from(api.library().unwrap()[0].cover.clone().unwrap());
    let bytes = std::fs::read(&old).unwrap();
    api.delete_source(first, &dir.join("media")).unwrap();
    std::fs::write(&old, bytes).unwrap();
    add(&api, &video(&dir, "blue"), &dir.join("media"));
    assert_eq!(api.library().unwrap()[0].cover, None);
}

#[test]
fn the_main_color_of_a_cover_is_the_color_the_eye_sees() {
    let dir = workdir("color");
    let api = open(&dir);
    let id = add(&api, &video(&dir, "orange"), &dir.join("media"));
    assert_eq!(api.cover_color(id, &Ffmpeg::from_path()).unwrap(), None);
    api.missing_covers().unwrap()[0].make(&Ffmpeg::from_path()).unwrap();
    let color = api.cover_color(id, &Ffmpeg::from_path()).unwrap().unwrap();
    let part = |i: usize| i32::from_str_radix(&color[i..i + 2], 16).unwrap();
    // CSS orange is #FFA500; JPEG moves it a little.
    assert!((part(1) - 255).abs() < 12 && (part(3) - 165).abs() < 12 && part(5) < 12, "{color}");
}
