use fukikae_core::subtitle::Cue;
use fukikae_youtube::{parse_json3, parse_player, parse_title, video_id, visitor_data, Kind, YtError};

fn fixture(name: &str) -> String {
    std::fs::read_to_string(std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures").join(name)).unwrap()
}

#[test]
fn video_ids_come_from_every_common_link_shape() {
    for url in [
        "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
        "https://youtube.com/watch?feature=share&v=dQw4w9WgXcQ&t=42s",
        "https://m.youtube.com/watch?v=dQw4w9WgXcQ",
        "https://youtu.be/dQw4w9WgXcQ?si=abc",
        "https://www.youtube.com/shorts/dQw4w9WgXcQ",
        "https://www.youtube.com/embed/dQw4w9WgXcQ",
        "https://www.youtube.com/live/dQw4w9WgXcQ?feature=shared",
        "youtube.com/watch?v=dQw4w9WgXcQ",
        "  dQw4w9WgXcQ ",
    ] {
        assert_eq!(video_id(url).as_deref(), Some("dQw4w9WgXcQ"), "{url}");
    }
}

#[test]
fn other_links_and_text_have_no_video_id() {
    for s in ["https://example.com/watch?v=dQw4w9WgXcQ", "https://www.youtube.com/watch?v=short", "https://www.youtube.com/@channel", "", "hello world"] {
        assert_eq!(video_id(s), None, "{s}");
    }
}

#[test]
fn player_response_lists_title_length_and_caption_tracks() {
    let p = parse_player(&fixture("player.json")).unwrap();
    assert_eq!((p.title.as_str(), p.duration_ms), ("京都の古いお寺を歩く", Some(824_000)));
    let ja = p.pick("ja").unwrap();
    assert_eq!(ja.kind, Kind::Manual, "manual Japanese wins over auto-generated");
    assert!(ja.url.ends_with("lang=ja"));
    assert_eq!(p.pick("vi").unwrap().kind, Kind::Manual);
    assert!(p.pick("ko").is_none());
}

#[test]
fn auto_generated_captions_are_used_when_there_is_nothing_else() {
    let mut p = parse_player(&fixture("player.json")).unwrap();
    p.tracks.retain(|t| !(t.lang == "ja" && t.kind == Kind::Manual));
    assert_eq!(p.pick("ja").unwrap().kind, Kind::Auto);
}

#[test]
fn a_video_without_captions_has_no_tracks() {
    let p = parse_player(&fixture("player-nocaptions.json")).unwrap();
    assert!(p.tracks.is_empty());
    assert_eq!(p.duration_ms, Some(61_000));
}

#[test]
fn an_unplayable_video_says_why() {
    match parse_player(&fixture("player-private.json")) {
        Err(YtError::Unplayable(reason)) => assert_eq!(reason, "This video is private"),
        other => panic!("{other:?}"),
    }
}

#[test]
fn json3_events_become_cues_without_overlap_or_empty_lines() {
    let cues = parse_json3(&fixture("captions.json3")).unwrap();
    assert_eq!(
        cues,
        vec![
            Cue { start_ms: 1200, end_ms: 3500, text: "今日は京都に来ました".into() },
            Cue { start_ms: 3500, end_ms: 6500, text: "古いお寺がたくさんあります".into() },
            Cue { start_ms: 7000, end_ms: 8000, text: "[音楽]".into() },
        ]
    );
}

#[test]
fn visitor_data_is_read_from_the_watch_page() {
    let html = r#"<script>ytcfg.set({"INNERTUBE_CONTEXT":{"client":{"hl":"en","visitorData":"Cgt4eV9hYmMxMjM%3D","clientName":"WEB"}}});</script>"#;
    assert_eq!(visitor_data(html).as_deref(), Some("Cgt4eV9hYmMxMjM%3D"));
    assert_eq!(visitor_data("<html></html>"), None);
}

/// Talks to YouTube. Run by hand: cargo test -p fukikae-youtube -- --ignored
#[test]
#[ignore]
fn live_fetch_of_a_captioned_video() {
    let id = std::env::var("FUKIKAE_YT_ID").unwrap_or_else(|_| "s_9HjSpxPj8".into());
    let c = fukikae_youtube::fetch(&id).unwrap();
    println!("{} {:?} ja={:?} vi={:?}", c.title, c.duration_ms, c.ja.as_ref().map(|(k, v)| (*k, v.len())), c.vi.as_ref().map(Vec::len));
    assert!(!c.title.is_empty());
}

#[test]
fn the_audio_stream_is_picked_from_the_player_response() {
    let p = parse_player(&fixture("player-nocaptions.json")).unwrap();

    let a = p.best_audio().unwrap();

    // AAC in mp4 (itag 140) is preferred; streams that need a signature are skipped.
    assert_eq!(a.itag, 140);
    assert_eq!(a.content_length, Some(990_000));
    assert!(a.url.ends_with("itag=140"));
    assert!(p.audio.iter().all(|f| f.itag != 139 && f.itag != 137));
}

#[test]
fn a_player_without_streams_has_no_audio() {
    assert!(parse_player(&fixture("player.json")).unwrap().best_audio().is_none());
}

#[test]
fn the_title_is_read_from_an_oembed_answer() {
    assert_eq!(parse_title(r#"{"title":" 京都のお寺 ","type":"video"}"#).as_deref(), Some("京都のお寺"));
    assert_eq!(parse_title(r#"{"title":""}"#), None);
    assert_eq!(parse_title("Too Many Requests"), None);
}
