//! YouTube Sources through the API, with captions handed in (no network).
use fukikae_api::{Api, ApiError, KindDto, OriginDto};
use fukikae_core::subtitle::Cue;
use fukikae_youtube::{Captions, Kind};

fn api(name: &str) -> (Api, std::path::PathBuf) {
    let d = std::env::temp_dir().join(format!("fukikae-api-yt-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    (Api::open(&d).unwrap(), d)
}

fn cue(s: u64, e: u64, t: &str) -> Cue {
    Cue { start_ms: s, end_ms: e, text: t.into() }
}

#[test]
fn a_bad_link_is_refused_before_any_network() {
    assert!(matches!(fukikae_api::youtube_id("https://example.com/video"), Err(ApiError::InvalidYoutubeLink)));
    assert_eq!(fukikae_api::youtube_id("https://youtu.be/dQw4w9WgXcQ").unwrap(), "dQw4w9WgXcQ");
}

#[test]
fn captions_become_a_youtube_source_with_paired_vietnamese() {
    let (api, _) = api("caps");
    let caps = Captions {
        title: "京都の古いお寺を歩く".into(),
        duration_ms: Some(824_000),
        ja: Some((Kind::Manual, vec![cue(0, 2_000, "お寺に行きました。"), cue(2_000, 4_000, "静かでした。")])),
        vi: Some(vec![cue(0, 2_000, "Mình đã đến chùa.")]),
    };
    let id = api.add_youtube("dQw4w9WgXcQ", caps).unwrap();

    let s = api.study(id).unwrap();
    assert_eq!((s.source.kind, s.source.title.as_str(), s.source.media_path.as_str()), (KindDto::Youtube, "京都の古いお寺を歩く", "dQw4w9WgXcQ"));
    assert_eq!((s.source.ja_origin, s.source.vi_origin), (Some(OriginDto::Youtube), Some(OriginDto::Youtube)));
    assert_eq!(s.lines.len(), 2);
    assert_eq!(s.lines[0].vi.as_ref().unwrap().text, "Mình đã đến chùa.");
}

#[test]
fn the_same_video_twice_opens_the_existing_source() {
    let (api, _) = api("twice");
    let caps = || Captions { title: "A".into(), duration_ms: None, ja: Some((Kind::Auto, vec![cue(0, 1_000, "はい。")])), vi: None };
    let a = api.add_youtube("dQw4w9WgXcQ", caps()).unwrap();
    let b = api.add_youtube("dQw4w9WgXcQ", caps()).unwrap();
    assert_eq!(a, b);
    assert_eq!(api.library().unwrap().len(), 1);
}

#[test]
fn a_video_without_captions_waits_for_a_subtitle_file() {
    let (api, dir) = api("nocaps");
    let id = api.add_youtube("aaaaaaaaaaa", Captions { title: "Vlog".into(), duration_ms: Some(61_000), ja: None, vi: None }).unwrap();
    assert!(api.study(id).unwrap().lines.is_empty());

    let ja = dir.join("vlog.ja.srt");
    std::fs::write(&ja, "1\n00:00:00,000 --> 00:00:01,500\nこんにちは。\n\n2\n00:00:01,500 --> 00:00:03,000\n元気です。\n").unwrap();
    let vi = dir.join("vlog.vi.srt");
    std::fs::write(&vi, "1\n00:00:00,000 --> 00:00:01,500\nXin chào.\n").unwrap();
    api.attach_subtitles(id, &[ja]).unwrap();
    api.attach_subtitles(id, &[vi]).unwrap();

    let s = api.study(id).unwrap();
    assert_eq!(s.lines.iter().map(|l| l.ja.as_str()).collect::<Vec<_>>(), vec!["こんにちは。", "元気です。"]);
    assert_eq!(s.lines[0].vi.as_ref().unwrap().text, "Xin chào.");
    assert_eq!(s.source.ja_origin, Some(OriginDto::File));
}

#[test]
fn attaching_a_file_with_no_japanese_or_vietnamese_is_refused() {
    let (api, dir) = api("attach-bad");
    let id = api.add_youtube("aaaaaaaaaaa", Captions { title: "Vlog".into(), duration_ms: None, ja: None, vi: None }).unwrap();
    let en = dir.join("en.srt");
    std::fs::write(&en, "1\n00:00:00,000 --> 00:00:01,500\nHello there.\n").unwrap();
    assert!(matches!(api.attach_subtitles(id, &[en]), Err(ApiError::NoSubtitles)));
}

#[test]
fn a_word_saved_from_youtube_knows_where_its_example_came_from() {
    let (api, _) = api("example-kind");
    let caps = Captions { title: "A".into(), duration_ms: None, ja: Some((Kind::Manual, vec![cue(1_000, 2_000, "お寺です。")])), vi: None };
    let id = api.add_youtube("dQw4w9WgXcQ", caps).unwrap();
    let line = api.study(id).unwrap().lines[0].id;
    api.save_word("寺", "てら", "", line, Some(1_000)).unwrap();
    assert_eq!(api.saved_words().unwrap()[0].examples[0].source_kind, KindDto::Youtube);
}

#[test]
fn adding_a_captionless_video_again_retries_its_captions() {
    let (api, _) = api("retry");
    let a = api.add_youtube("dQw4w9WgXcQ", Captions { title: "A".into(), duration_ms: None, ja: None, vi: None }).unwrap();
    assert!(!api.has_japanese(a).unwrap());
    let b = api.add_youtube("dQw4w9WgXcQ", Captions { title: "A".into(), duration_ms: None, ja: Some((Kind::Manual, vec![cue(0, 1_000, "はい。")])), vi: None }).unwrap();
    assert_eq!(a, b);
    assert!(api.has_japanese(a).unwrap());
    assert_eq!(api.study(a).unwrap().lines.len(), 1);
}

#[test]
fn a_network_youtube_limits_is_told_to_wait_not_to_check_the_connection() {
    for reason in ["abc: Sign in to confirm you’re not a bot. Use --cookies", "Unable to download webpage: HTTP Error 429: Too Many Requests", "http status: 429"] {
        assert!(matches!(ApiError::youtube_audio(reason.into()), ApiError::YoutubeLimited), "{reason}");
    }
    assert!(matches!(ApiError::youtube_audio("abc: Private video".into()), ApiError::YoutubeAudio(_)));
}
