//! Whisper captions appended as they finish, and Machine translation filling missing VI (spec 5.6, 5.7).
use std::path::{Path, PathBuf};
use std::process::Command;

use fukikae_api::{import, Api, ApiError, CaptionMedia, OriginDto};
use fukikae_media::Ffmpeg;

fn workdir(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("fukikae-api-cap-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    d
}

/// A 3 s video with sound and a Vietnamese subtitle file, but no Japanese.
fn video_without_japanese(api: &Api, dir: &Path) -> i64 {
    let video = dir.join("寺.mp4");
    assert!(Command::new("ffmpeg")
        .args(["-y", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=size=160x90:rate=10:duration=3",
               "-f", "lavfi", "-i", "sine=frequency=440:duration=3", "-c:v", "libx264", "-c:a", "aac", "-shortest"])
        .arg(&video).status().unwrap().success());
    let vi = dir.join("寺.vi.srt");
    std::fs::write(&vi, "1\n00:00:00,100 --> 00:00:01,300\nMình đã đến chùa.\n\n2\n00:00:01,600 --> 00:00:02,800\nCó một phát hiện mới.\n").unwrap();
    api.add_import(import::prepare(&Ffmpeg::from_path(), &[video, vi], &dir.join("cache")).unwrap()).unwrap()
}

#[test]
fn whisper_lines_can_be_studied_while_the_rest_is_still_running() {
    let dir = workdir("whisper");
    let api = Api::open(&dir.join("data"), None).unwrap();
    let id = video_without_japanese(&api, &dir);

    let job = api.begin_captions(id).unwrap();
    assert!(matches!(&job.media, CaptionMedia::File(p) if p.ends_with(".mp4")));
    api.add_caption(job.track_id, 0, 1_400, "お寺に行きました。").unwrap();

    let early = api.study(id).unwrap();
    assert_eq!(early.lines.len(), 1);
    assert_eq!(early.source.ja_origin, Some(OriginDto::Whisper));

    api.add_caption(job.track_id, 1_500, 2_900, "新しい発見があります。").unwrap();
    api.end_captions(id, job.track_id).unwrap();

    let done = api.study(id).unwrap();
    assert_eq!(done.lines.iter().map(|l| l.ja.as_str()).collect::<Vec<_>>(), ["お寺に行きました。", "新しい発見があります。"]);
    assert_eq!(done.lines[1].start_ms, 1_500);
    assert_eq!(done.lines[0].vi.as_ref().unwrap().text, "Mình đã đến chùa.", "the Vietnamese file is paired once captions finish");
}

#[test]
fn captions_are_only_made_for_video() {
    let dir = workdir("doc");
    let api = Api::open(&dir.join("data"), None).unwrap();
    let id = api.add_text("", "春が来た。").unwrap();
    assert!(matches!(api.begin_captions(id), Err(ApiError::CaptionsNeedVideo)));
}

#[test]
fn machine_translation_fills_only_lines_without_vietnamese() {
    let dir = workdir("mt");
    let api = Api::open(&dir.join("data"), None).unwrap();
    let id = api.add_text("", "春が来た。\n桜が咲いている。\nきれいですね！").unwrap();
    let lines = api.study(id).unwrap().lines;
    api.set_learner_translation(lines[1].id, "Hoa anh đào đang nở.").unwrap();

    let todo = api.to_translate(id, false).unwrap();
    assert_eq!(todo, [[(lines[0].id, "春が来た。".to_string())], [(lines[2].id, "きれいですね！".to_string())]]);

    for (line, _) in todo.iter().flatten() {
        api.add_machine_translation(*line, "bản dịch máy").unwrap();
    }

    let view = api.study(id).unwrap();
    let vi: Vec<_> = view.lines.iter().map(|l| l.vi.clone().unwrap()).collect();
    assert!(vi[0].machine && vi[0].text == "bản dịch máy");
    assert!(!vi[1].machine && vi[1].text == "Hoa anh đào đang nở.", "the learner's own translation wins");
    assert!(vi[2].machine);
    assert!(api.to_translate(id, false).unwrap().is_empty());
    assert_eq!(api.to_translate(id, true).unwrap(), todo, "translating again leaves the learner's Line out");
}

#[test]
fn a_learner_edit_survives_retranslation() {
    let dir = workdir("edit");
    let api = Api::open(&dir.join("data"), None).unwrap();
    let id = api.add_text("", "春が来た。").unwrap();
    let line = api.study(id).unwrap().lines[0].id;
    api.add_machine_translation(line, "Mùa xuân đã tới.").unwrap();
    api.set_learner_translation(line, "Xuân về rồi.").unwrap();

    api.add_machine_translation(line, "Mùa xuân đến.").unwrap();

    let vi = api.study(id).unwrap().lines[0].vi.clone().unwrap();
    assert_eq!((vi.text.as_str(), vi.machine), ("Xuân về rồi.", false));
}

#[test]
fn machine_translations_survive_pairing_with_a_vietnamese_file() {
    let dir = workdir("keepmt");
    let api = Api::open(&dir.join("data"), None).unwrap();
    let id = video_without_japanese(&api, &dir);
    let job = api.begin_captions(id).unwrap();
    api.add_caption(job.track_id, 0, 1_400, "お寺に行きました。").unwrap();
    api.add_caption(job.track_id, 1_500, 2_900, "新しい発見があります。").unwrap();
    api.add_caption(job.track_id, 5_000, 5_900, "また来ます。").unwrap();
    api.end_captions(id, job.track_id).unwrap();
    let last = api.study(id).unwrap().lines[2].id;
    assert_eq!(api.to_translate(id, true).unwrap(), [[(last, "また来ます。".to_string())]], "the file covers only the first two");
    api.add_machine_translation(last, "Mình sẽ quay lại.").unwrap();

    api.end_captions(id, job.track_id).unwrap();

    let vi = api.study(id).unwrap().lines[2].vi.clone().unwrap();
    assert_eq!((vi.text.as_str(), vi.machine), ("Mình sẽ quay lại.", true));
}

#[test]
fn a_caption_run_that_made_no_lines_leaves_nothing_behind() {
    let dir = workdir("empty");
    let api = Api::open(&dir.join("data"), None).unwrap();
    let id = video_without_japanese(&api, &dir);
    let job = api.begin_captions(id).unwrap();

    api.end_captions(id, job.track_id).unwrap();

    assert!(api.study(id).unwrap().source.ja_origin.is_none());
}

#[test]
fn a_youtube_video_without_japanese_gets_captions_from_its_audio() {
    let dir = workdir("yt");
    let api = Api::open(&dir.join("data"), None).unwrap();
    let id = api.add_youtube("dQw4w9WgXcQ", fukikae_youtube::Captions { title: "Vlog".into(), duration_ms: Some(61_000), ja: None, vi: None }).unwrap();

    assert_eq!(api.caption_media(id).unwrap(), CaptionMedia::Youtube("dQw4w9WgXcQ".into()));
    let job = api.begin_captions(id).unwrap();
    api.add_caption(job.track_id, 0, 1_000, "こんにちは。").unwrap();
    api.end_captions(id, job.track_id).unwrap();

    assert_eq!(api.study(id).unwrap().source.ja_origin, Some(OriginDto::Whisper));
}

#[test]
fn a_sentence_cut_over_several_lines_is_translated_whole() {
    let dir = workdir("whole");
    let api = Api::open(&dir.join("data"), None).unwrap();
    let id = video_without_japanese(&api, &dir);
    let job = api.begin_captions(id).unwrap();
    api.add_caption(job.track_id, 5_000, 5_900, "この間、友達と").unwrap();
    api.add_caption(job.track_id, 5_900, 6_800, "カフェに行ったんです。").unwrap();
    let lines = api.study(id).unwrap().lines;
    api.add_machine_translation(lines[0].id, "Hôm trước, cùng bạn").unwrap();

    let todo = api.to_translate(id, false).unwrap();

    assert_eq!(todo.len(), 1);
    assert_eq!(todo[0].iter().map(|(id, _)| *id).collect::<Vec<_>>(), [lines[0].id, lines[1].id], "its first Line comes along");
    assert!(api.is_spoken(id).unwrap());
    let text = api.add_text("", "春が来た。").unwrap();
    assert!(!api.is_spoken(text).unwrap());
}
