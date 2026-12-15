use fukikae_core::language::Lang;
use fukikae_core::subtitle::Cue;
use fukikae_store::{NewSource, SourceKind, Store, TrackOrigin};

fn cue(start_ms: u64, end_ms: u64, text: &str) -> Cue {
    Cue { start_ms, end_ms, text: text.into() }
}

fn video(store: &Store) -> i64 {
    store.add_source(&NewSource {
        kind: SourceKind::LocalVideo,
        title: "京都の古いお寺を歩く".into(),
        origin_uri: "C:/videos/kyoto.mkv".into(),
        media_path: Some("C:/cache/kyoto.mp4".into()),
        duration_ms: Some(824_000),
    }).unwrap()
}

#[test]
fn study_lines_pair_vietnamese_and_mark_machine_translation() {
    let store = Store::open_in_memory().unwrap();
    let src = video(&store);
    let ja = store.add_track(src, Lang::Ja, TrackOrigin::File, &[cue(0, 2_000, "庭が静かです。"), cue(2_000, 4_000, "きれいでした。")]).unwrap();
    let vi = store.add_track(src, Lang::Vi, TrackOrigin::Machine, &[cue(0, 2_000, "Khu vườn yên tĩnh.")]).unwrap();
    store.pair_tracks(ja, vi, &[Some(0), None]).unwrap();

    let lines = store.study_lines(src).unwrap();
    assert_eq!(lines.len(), 2);
    assert_eq!(lines[0].ja, "庭が静かです。");
    let vi0 = lines[0].vi.as_ref().unwrap();
    assert_eq!((vi0.text.as_str(), vi0.machine), ("Khu vườn yên tĩnh.", true));
    assert!(lines[1].vi.is_none());
}

#[test]
fn a_learner_translation_wins_and_is_not_machine() {
    let store = Store::open_in_memory().unwrap();
    let src = video(&store);
    let ja = store.add_track(src, Lang::Ja, TrackOrigin::File, &[cue(0, 2_000, "庭が静かです。")]).unwrap();
    let vi = store.add_track(src, Lang::Vi, TrackOrigin::Machine, &[cue(0, 2_000, "Vườn im.")]).unwrap();
    store.pair_tracks(ja, vi, &[Some(0)]).unwrap();
    let line = store.study_lines(src).unwrap()[0].id;

    store.set_learner_translation(line, "Khu vườn thật yên tĩnh.").unwrap();
    let vi0 = store.study_lines(src).unwrap()[0].vi.clone().unwrap();
    assert_eq!((vi0.text.as_str(), vi0.machine), ("Khu vườn thật yên tĩnh.", false));
}

#[test]
fn the_source_offset_shifts_every_line() {
    let store = Store::open_in_memory().unwrap();
    let src = video(&store);
    store.add_track(src, Lang::Ja, TrackOrigin::File, &[cue(1_000, 2_000, "A"), cue(3_000, 4_000, "B")]).unwrap();
    store.set_offset(src, -300).unwrap();
    let lines = store.study_lines(src).unwrap();
    assert_eq!((lines[0].start_ms, lines[0].end_ms), (700, 1_700));
    assert_eq!((lines[1].start_ms, lines[1].end_ms), (2_700, 3_700));
}

#[test]
fn re_pairing_with_a_new_vietnamese_track_drops_old_pairs() {
    let store = Store::open_in_memory().unwrap();
    let src = video(&store);
    let ja = store.add_track(src, Lang::Ja, TrackOrigin::File, &[cue(0, 1_000, "A"), cue(1_000, 2_000, "B")]).unwrap();
    let vi1 = store.add_track(src, Lang::Vi, TrackOrigin::Machine, &[cue(0, 1_000, "a1"), cue(1_000, 2_000, "b1")]).unwrap();
    store.pair_tracks(ja, vi1, &[Some(0), Some(1)]).unwrap();
    let vi2 = store.add_track(src, Lang::Vi, TrackOrigin::File, &[cue(0, 1_000, "a2")]).unwrap();
    store.pair_tracks(ja, vi2, &[Some(0), None]).unwrap();
    let vi: Vec<_> = store.study_lines(src).unwrap().into_iter().map(|l| l.vi.map(|v| v.text)).collect();
    assert_eq!(vi, vec![Some("a2".to_string()), None]);
}

#[test]
fn a_newer_japanese_track_replaces_the_older_one_in_study() {
    let store = Store::open_in_memory().unwrap();
    let src = video(&store);
    store.add_track(src, Lang::Ja, TrackOrigin::Embedded, &[cue(0, 1_000, "old")]).unwrap();
    store.add_track(src, Lang::Ja, TrackOrigin::File, &[cue(0, 1_000, "new")]).unwrap();
    let ja: Vec<_> = store.study_lines(src).unwrap().into_iter().map(|l| l.ja).collect();
    assert_eq!(ja, vec!["new"]);
}

#[test]
fn a_line_clip_gives_the_media_and_times_with_the_offset() {
    let store = Store::open_in_memory().unwrap();
    let src = video(&store);
    store.add_track(src, Lang::Ja, TrackOrigin::File, &[cue(1_000, 2_500, "庭が静かです。")]).unwrap();
    store.set_offset(src, 200).unwrap();
    let id = store.study_lines(src).unwrap()[0].id;

    let clip = store.line_clip(id).unwrap();
    assert_eq!(clip.media_path.as_deref(), Some("C:/cache/kyoto.mp4"));
    assert_eq!((clip.start_ms, clip.end_ms), (1_200, 2_700));
    assert!(matches!(store.line_clip(id + 50), Err(fukikae_store::StoreError::NotFound)));
}

#[test]
fn clearing_a_learner_translation_brings_back_the_paired_line() {
    let store = Store::open_in_memory().unwrap();
    let src = video(&store);
    let ja = store.add_track(src, Lang::Ja, TrackOrigin::File, &[cue(0, 2_000, "庭が静かです。")]).unwrap();
    let vi = store.add_track(src, Lang::Vi, TrackOrigin::File, &[cue(0, 2_000, "Vườn yên tĩnh.")]).unwrap();
    store.pair_tracks(ja, vi, &[Some(0)]).unwrap();
    let line = store.study_lines(src).unwrap()[0].id;
    store.set_learner_translation(line, "Của mình").unwrap();

    store.set_learner_translation(line, "").unwrap();
    assert_eq!(store.study_lines(src).unwrap()[0].vi.as_ref().unwrap().text, "Vườn yên tĩnh.");
}
