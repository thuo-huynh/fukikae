use chrono::{Duration, TimeZone, Utc};
use fukikae_core::language::Lang;
use fukikae_core::review::Grade;
use fukikae_core::subtitle::Cue;
use fukikae_store::{NewSource, SaveWord, SourceKind, Store, TrackOrigin};

fn setup() -> (Store, i64, Vec<i64>) {
    let store = Store::open_in_memory().unwrap();
    let src = store.add_source(&NewSource {
        kind: SourceKind::LocalVideo, title: "京都".into(), origin_uri: "kyoto.mkv".into(),
        media_path: None, duration_ms: None,
    }).unwrap();
    let cues = [
        Cue { start_ms: 261_000, end_ms: 266_000, text: "お寺に行きました。".into() },
        Cue { start_ms: 267_000, end_ms: 271_000, text: "朝早く行ったので".into() },
    ];
    store.add_track(src, Lang::Ja, TrackOrigin::File, &cues).unwrap();
    let ids = store.study_lines(src).unwrap().iter().map(|l| l.id).collect();
    (store, src, ids)
}

fn iku(line: i64, at_ms: u64) -> SaveWord {
    SaveWord { lemma: "行く".into(), reading: "いく".into(), meaning_vi: "đi".into(), line_id: line, at_ms: Some(at_ms) }
}

#[test]
fn saving_two_forms_of_a_word_keeps_one_saved_word_with_two_examples() {
    let (store, _, lines) = setup();
    let t0 = Utc.with_ymd_and_hms(2026, 12, 15, 9, 0, 0).unwrap();
    let a = store.save_word(&iku(lines[0], 261_000), t0).unwrap();
    let b = store.save_word(&iku(lines[1], 267_000), t0 + Duration::minutes(1)).unwrap();
    assert_eq!(a, b);

    let words = store.saved_words().unwrap();
    assert_eq!(words.len(), 1);
    let w = &words[0];
    assert_eq!((w.lemma.as_str(), w.meaning_vi.as_str()), ("行く", "đi"));
    let texts: Vec<_> = w.examples.iter().map(|e| e.ja.as_str()).collect();
    assert_eq!(texts, vec!["朝早く行ったので", "お寺に行きました。"], "most recent first");
    assert_eq!(store.due_cards(t0 + Duration::minutes(2), 200).unwrap().len(), 1);
}

#[test]
fn a_reviewed_card_leaves_the_queue_until_it_is_due_again() {
    let (store, _, lines) = setup();
    let t0 = Utc.with_ymd_and_hms(2026, 12, 15, 9, 0, 0).unwrap();
    let id = store.save_word(&iku(lines[0], 261_000), t0).unwrap();
    let due = store.due_cards(t0, 200).unwrap();
    assert_eq!(due[0].saved_word_id, id);
    assert_eq!(due[0].example.as_ref().unwrap().ja, "お寺に行きました。");

    store.record_review(id, Grade::Good, t0).unwrap();
    assert!(store.due_cards(t0 + Duration::minutes(1), 200).unwrap().is_empty());
    assert_eq!(store.reviews_in_last_day(t0 + Duration::minutes(1)).unwrap(), 1);
    assert_eq!(store.due_cards(t0 + Duration::days(60), 200).unwrap().len(), 1);
}

#[test]
fn deleting_a_source_keeps_its_saved_words() {
    let (store, src, lines) = setup();
    let t0 = Utc::now();
    store.save_word(&iku(lines[0], 261_000), t0).unwrap();
    store.delete_source(src).unwrap();
    let words = store.saved_words().unwrap();
    assert_eq!(words.len(), 1);
    assert!(words[0].examples.is_empty());
    assert_eq!(store.due_cards(t0 + Duration::seconds(1), 200).unwrap().len(), 1);
}

#[test]
fn unsaving_removes_the_card_and_editing_changes_the_meaning() {
    let (store, _, lines) = setup();
    let t0 = Utc::now();
    let id = store.save_word(&iku(lines[0], 261_000), t0).unwrap();
    store.set_meaning(id, "đi, đến").unwrap();
    assert_eq!(store.saved_words().unwrap()[0].meaning_vi, "đi, đến");
    store.unsave(id).unwrap();
    assert!(store.saved_words().unwrap().is_empty());
    assert!(store.due_cards(t0 + Duration::seconds(1), 200).unwrap().is_empty());
}

#[test]
fn the_grade_preview_matches_where_grading_sends_the_card() {
    let (store, _, lines) = setup();
    let t0 = Utc.with_ymd_and_hms(2026, 12, 15, 9, 0, 0).unwrap();
    let id = store.save_word(&iku(lines[0], 261_000), t0).unwrap();
    let now = t0 + Duration::minutes(5);

    let preview = store.grade_preview(id, now).unwrap();
    assert!(preview[0] < preview[2] && preview[2] < preview[3]);
    store.record_review(id, Grade::Good, now).unwrap();
    assert!(store.due_cards(preview[2] - Duration::seconds(1), 200).unwrap().is_empty());
    assert_eq!(store.due_cards(preview[2], 200).unwrap().len(), 1);
}
