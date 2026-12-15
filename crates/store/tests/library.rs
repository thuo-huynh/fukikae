use chrono::{TimeZone, Utc};
use fukikae_core::language::Lang;
use fukikae_core::subtitle::Cue;
use fukikae_store::{NewSource, SaveWord, SourceKind, Store, TrackOrigin};

fn cue(start_ms: u64, end_ms: u64, text: &str) -> Cue {
    Cue { start_ms, end_ms, text: text.into() }
}

fn video(store: &Store, title: &str) -> i64 {
    store
        .add_source(&NewSource {
            kind: SourceKind::LocalVideo,
            title: title.into(),
            origin_uri: format!("C:/videos/{title}.mkv"),
            media_path: Some(format!("C:/cache/{title}.mp4")),
            duration_ms: Some(824_000),
        })
        .unwrap()
}

#[test]
fn the_library_lists_sources_with_counts_and_progress() {
    let store = Store::open_in_memory().unwrap();
    let kyoto = video(&store, "kyoto");
    let ja = store
        .add_track(kyoto, Lang::Ja, TrackOrigin::File, &[cue(0, 1_000, "庭が静か。"), cue(1_000, 2_000, "行った。"), cue(2_000, 3_000, "来た。"), cue(3_000, 4_000, "見た。")])
        .unwrap();
    store.add_track(kyoto, Lang::Vi, TrackOrigin::File, &[cue(0, 1_000, "Vườn yên tĩnh.")]).unwrap();
    let lines = store.study_lines(kyoto).unwrap();
    let _ = ja;
    store
        .save_word(&SaveWord { lemma: "静か".into(), reading: "しずか".into(), meaning_vi: String::new(), line_id: lines[0].id, at_ms: Some(0) }, Utc::now())
        .unwrap();
    let at = Utc.with_ymd_and_hms(2026, 12, 15, 8, 0, 0).unwrap();
    store.set_progress(kyoto, lines[1].id, at).unwrap();
    let empty = video(&store, "empty");

    let lib = store.library().unwrap();
    assert_eq!(lib.len(), 2);
    // Most recently studied first; never-studied after.
    let k = &lib[0];
    assert_eq!(k.id, kyoto);
    assert_eq!(k.title, "kyoto");
    assert_eq!(k.kind, SourceKind::LocalVideo);
    assert_eq!(k.line_count, 4);
    assert_eq!(k.saved_count, 1);
    assert_eq!(k.progress_idx, Some(1));
    assert_eq!(k.last_studied_at, Some(at));
    assert_eq!(k.ja_origin, Some(TrackOrigin::File));
    assert_eq!(k.vi_origin, Some(TrackOrigin::File));
    assert_eq!(lib[1].id, empty);
    assert_eq!(lib[1].line_count, 0);
    assert_eq!(lib[1].progress_idx, None);
}

#[test]
fn a_source_can_be_read_back_with_its_offset() {
    let store = Store::open_in_memory().unwrap();
    let id = video(&store, "kyoto");
    store.set_offset(id, -300).unwrap();

    let s = store.source(id).unwrap();
    assert_eq!(s.title, "kyoto");
    assert_eq!(s.media_path.as_deref(), Some("C:/cache/kyoto.mp4"));
    assert_eq!(s.duration_ms, Some(824_000));
    assert_eq!(s.offset_ms, -300);
    assert_eq!(s.progress_line_id, None);
    assert!(matches!(store.source(id + 99), Err(fukikae_store::StoreError::NotFound)));
}
