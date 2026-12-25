//! The M1 loop through the API: import a video with subtitles, study, look up, save, review.
//! Uses the system ffmpeg and the dictionary fixtures.
use std::path::{Path, PathBuf};
use std::process::Command;

use chrono::{Duration, Utc};
use fukikae_api::{import, Api, Grade, Role};
use fukikae_media::Ffmpeg;

fn workdir(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("fukikae-api-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    d
}

fn unidic() -> PathBuf {
    std::env::var_os("FUKIKAE_UNIDIC").expect("run scripts/fetch-unidic.sh").into()
}

fn dict(dir: &Path) -> PathBuf {
    let fx = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../dict/tests/fixtures");
    let out = dir.join("dict.sqlite");
    fukikae_dict::build(&fx.join("jmdict.json"), &out).unwrap();
    out
}

/// 3 s H.264 + AAC .mkv with an embedded Japanese SRT stream.
fn mkv(dir: &Path) -> PathBuf {
    let srt = dir.join("embedded.srt");
    std::fs::write(&srt, "1\n00:00:00,000 --> 00:00:01,400\nお寺に行きました。\n\n2\n00:00:01,500 --> 00:00:02,900\n新しい発見があります。\n").unwrap();
    let out = dir.join("京都.mkv");
    let ok = Command::new("ffmpeg")
        .args(["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=160x90:rate=10:duration=3",
               "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-i"])
        .arg(&srt)
        .args(["-map", "0:v", "-map", "1:a", "-map", "2:s", "-c:v", "libx264", "-c:a", "aac", "-c:s", "srt"])
        .arg(&out)
        .status().unwrap().success();
    assert!(ok);
    out
}

fn vi_srt(dir: &Path) -> PathBuf {
    let p = dir.join("京都.vi.srt");
    // UTF-8 with BOM and CRLF, as Windows tools write it.
    std::fs::write(&p, "\u{feff}1\r\n00:00:00,100 --> 00:00:01,300\r\nMình đã đến chùa.\r\n\r\n2\r\n00:00:01,600 --> 00:00:02,800\r\nCó một phát hiện mới.\r\n").unwrap();
    p
}

fn open(dir: &Path) -> Api {
    let mut api = Api::open(&dir.join("data")).unwrap();
    api.load_dictionary(&dict(dir)).unwrap();
    api.load_words(&unidic()).unwrap();
    api
}

#[test]
fn a_video_with_subtitles_becomes_a_studyable_source() {
    let dir = workdir("study");
    let api = open(&dir);
    let prepared = import::prepare(&Ffmpeg::from_path(), &[mkv(&dir), vi_srt(&dir)], &dir.join("cache")).unwrap();
    let id = api.add_import(prepared).unwrap();

    let view = api.study(id).unwrap();
    assert_eq!(view.source.title, "京都");
    assert!(view.source.media_path.ends_with(".fk.mp4"), "mkv is remuxed: {}", view.source.media_path);
    assert_eq!(view.lines.len(), 2);
    let l0 = &view.lines[0];
    assert_eq!(l0.ja, "お寺に行きました。");
    assert_eq!(l0.vi.as_ref().unwrap().text, "Mình đã đến chùa.");
    assert!(!l0.vi.as_ref().unwrap().machine);
    let verb = l0.words.iter().find(|w| w.surface == "行きました").unwrap();
    assert_eq!((verb.lemma.as_str(), verb.lemma_reading.as_str(), verb.role), ("行く", "いく", Some(Role::Verb)));

    let lib = api.library().unwrap();
    assert_eq!(lib.len(), 1);
    assert_eq!(lib[0].line_count, 2);
}

#[test]
fn a_video_without_japanese_subtitles_is_added_waiting_for_captions() {
    let dir = workdir("nojp");
    let api = open(&dir);
    let video = dir.join("silent.mp4");
    assert!(Command::new("ffmpeg")
        .args(["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=160x90:rate=10:duration=1", "-c:v", "libx264"])
        .arg(&video).status().unwrap().success());

    let id = api.add_import(import::prepare(&Ffmpeg::from_path(), &[video, vi_srt(&dir)], &dir.join("cache")).unwrap()).unwrap();

    let view = api.study(id).unwrap();
    assert!(view.lines.is_empty(), "no Japanese Lines until captions are made or a file is added");
    assert!(view.source.ja_origin.is_none());
}

#[test]
fn a_looked_up_word_is_saved_reviewed_and_rescheduled() {
    let dir = workdir("review");
    let api = open(&dir);
    let id = api.add_import(import::prepare(&Ffmpeg::from_path(), &[mkv(&dir), vi_srt(&dir)], &dir.join("cache")).unwrap()).unwrap();
    let line = api.study(id).unwrap().lines[0].clone();

    let look = api.lookup("行く", "いく").unwrap();
    assert_eq!(look.romaji, "iku");
    assert_eq!(look.entries[0].senses[0].glosses[0], "to go");
    assert!(look.saved.is_none());

    api.save_word("行く", "いく", "đi", line.id, Some(line.start_ms)).unwrap();
    let look = api.lookup("行く", "いく").unwrap();
    assert_eq!(look.saved.as_ref().unwrap().meaning_vi, "đi");
    assert_eq!(api.saved_words().unwrap().len(), 1);

    let now = Utc::now() + Duration::minutes(1);
    let queue = api.review_queue(now).unwrap();
    assert_eq!(queue.len(), 1);
    let card = &queue[0];
    assert_eq!(card.lemma, "行く");
    let ex = card.example.as_ref().unwrap();
    assert_eq!(ex.ja, "お寺に行きました。");
    assert_eq!(ex.source_title, "京都");
    assert_eq!(ex.vi.as_ref().map(|v| (v.text.as_str(), v.machine)), Some(("Mình đã đến chùa.", false)));
    assert!(ex.words.iter().any(|w| w.lemma == "行く"), "the example is analysed to highlight the word");
    assert!(card.next_due_ms[0] < card.next_due_ms[2]);

    let clip = api.clip(ex.line_id).unwrap();
    // Same times as the studied Line (ffmpeg versions differ by a few ms in embedded subtitle starts).
    assert_eq!((clip.source_id, clip.start_ms, clip.end_ms), (id, line.start_ms, line.end_ms));
    assert_eq!(clip.end_ms - clip.start_ms, 1_400);
    assert!(clip.media_path.ends_with(".fk.mp4"));

    assert!(api.saved_words().unwrap()[0].due_at <= now);
    api.grade(card.saved_word_id, Grade::Good, now).unwrap();
    assert!(api.saved_words().unwrap()[0].due_at > now);
    assert!(api.review_queue(now).unwrap().is_empty());
    assert_eq!(api.home(now).unwrap().due_count, 0);
}

#[test]
fn reading_corrections_and_offsets_stick() {
    let dir = workdir("fix");
    let api = open(&dir);
    let id = api.add_import(import::prepare(&Ffmpeg::from_path(), &[mkv(&dir), vi_srt(&dir)], &dir.join("cache")).unwrap()).unwrap();
    let line = api.study(id).unwrap().lines[0].clone();
    let idx = line.words.iter().position(|w| w.surface == "お寺").unwrap();

    api.correct_reading(line.id, idx, "おでら").unwrap();
    api.set_offset(id, 300).unwrap();
    api.set_learner_translation(line.id, "Mình đến chùa rồi.").unwrap();

    let view = api.study(id).unwrap();
    assert_eq!(view.source.offset_ms, 300);
    assert_eq!(view.lines[0].start_ms, line.start_ms + 300);
    assert_eq!(view.lines[0].words[idx].reading, "おでら");
    assert_eq!(view.lines[0].vi.as_ref().unwrap().text, "Mình đến chùa rồi.");
}

#[test]
fn home_shows_the_line_the_learner_stopped_at() {
    let dir = std::env::temp_dir().join(format!("fukikae-api-home-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let mut api = Api::open(&dir).unwrap();
    api.load_words(&unidic()).unwrap();
    let now = chrono::Utc::now();
    assert!(api.home(now).unwrap().current.is_none());

    let old = api.add_text("古い", "今日は寒いです。明日は暑いです。").unwrap();
    let new = api.add_text("新しい", "庭が静かです。").unwrap();
    let home = api.home(now).unwrap();
    // Nothing studied yet: the newest Source, from its start.
    assert_eq!((home.library[0].id, home.current.unwrap().ja.as_str()), (new, "庭が静かです。"));

    let second = api.study(old).unwrap().lines[1].id;
    api.set_progress(old, second).unwrap();
    let home = api.home(now).unwrap();
    let line = home.current.unwrap();
    assert_eq!((home.library[0].id, line.id, line.ja.as_str()), (old, second, "明日は暑いです。"));
    assert!(!line.words.is_empty());
}
