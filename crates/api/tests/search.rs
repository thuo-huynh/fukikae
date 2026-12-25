//! Quick find through the API: one question, three kinds of answer.
use std::path::PathBuf;
use std::time::Instant;

use fukikae_api::Api;
use fukikae_core::language::Lang;
use fukikae_core::subtitle::Cue;
use fukikae_store::{NewSource, SourceKind, Store, TrackOrigin};

fn workdir(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("fukikae-search-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    d
}

fn cue(i: u64, text: impl Into<String>) -> Cue {
    Cue { start_ms: i * 5_000, end_ms: i * 5_000 + 4_000, text: text.into() }
}

/// A video whose Lines have Vietnamese from this Track origin.
fn video(store: &Store, title: &str, lines: &[(&str, &str)], vi: TrackOrigin) -> i64 {
    let id = store
        .add_source(&NewSource { kind: SourceKind::LocalVideo, title: title.into(), origin_uri: format!("{title}.mp4"), media_path: None, duration_ms: None })
        .unwrap();
    let side = |f: fn(&(&str, &str)) -> String| lines.iter().enumerate().map(|(i, l)| cue(i as u64, f(l))).collect::<Vec<_>>();
    let ja = store.add_track(id, Lang::Ja, TrackOrigin::File, &side(|l| l.0.into())).unwrap();
    let vi = store.add_track(id, Lang::Vi, vi, &side(|l| l.1.into())).unwrap();
    store.pair_tracks(ja, vi, &(0..lines.len()).map(Some).collect::<Vec<_>>()).unwrap();
    id
}

fn setup(name: &str) -> (Api, i64) {
    let dir = workdir(name);
    let api = Api::open(&dir, None).unwrap();
    let store = Store::open(&dir.join("fukikae.sqlite")).unwrap();
    let id = video(
        &store,
        "Chùa cổ ở Kyoto",
        &[("お寺に行きました。", "Mình đã đến chùa."), ("新しい発見があります。", "Có điều mới để khám phá."), ("庭が静かなんです。", "Khu vườn rất yên tĩnh.")],
        TrackOrigin::Machine,
    );
    (api, id)
}

#[test]
fn one_question_finds_sources_lines_and_saved_words() {
    let (api, id) = setup("all");
    let line = api.study(id).unwrap().lines[0].clone();
    api.save_word("お寺", "おてら", "ngôi chùa", line.id, Some(0)).unwrap();

    let found = api.search("chua", 6).unwrap();
    assert_eq!(found.sources.iter().map(|s| (s.id, s.title.as_str())).collect::<Vec<_>>(), [(id, "Chùa cổ ở Kyoto")]);
    assert_eq!(found.lines.len(), 1);
    let l = &found.lines[0];
    assert_eq!((l.id, l.source_id, l.source_title.as_str(), l.ja.as_str(), l.start_ms), (line.id, id, "Chùa cổ ở Kyoto", "お寺に行きました。", Some(0)));
    assert!(l.vi.as_ref().unwrap().machine, "machine translation stays marked in results");
    assert_eq!((found.words[0].lemma.as_str(), found.words[0].meaning_vi.as_str()), ("お寺", "ngôi chùa"));

    assert_eq!(api.search("otera", 6).unwrap().words.len(), 1);
    assert_eq!(api.search("静か", 6).unwrap().lines[0].ja, "庭が静かなんです。");
}

#[test]
fn the_learners_own_translation_is_searched_and_the_offset_counts() {
    let (api, id) = setup("own");
    let line = api.study(id).unwrap().lines[1].id;
    api.set_learner_translation(line, "Một khám phá thú vị").unwrap();
    api.set_offset(id, 700).unwrap();
    let found = api.search("thu vi", 6).unwrap();
    assert_eq!(found.lines.len(), 1);
    assert!(!found.lines[0].vi.as_ref().unwrap().machine);
    assert_eq!(found.lines[0].start_ms, Some(5_700));
    assert!(api.search("dieu moi", 6).unwrap().lines.is_empty(), "the machine text it replaced is gone");
}

#[test]
fn only_so_many_of_each_kind_and_nothing_for_a_blank_question() {
    let (api, _) = setup("limit");
    assert_eq!(api.search("。", 2).unwrap().lines.len(), 2);
    let none = api.search("  ", 6).unwrap();
    assert!(none.sources.is_empty() && none.lines.is_empty() && none.words.is_empty());
}

/// cargo test --release -p fukikae-api --test search -- --ignored --nocapture
#[test]
#[ignore = "a measurement, only meaningful with --release"]
fn fifty_thousand_lines_answer_within_a_tenth_of_a_second() {
    let dir = workdir("speed");
    let api = Api::open(&dir, None).unwrap();
    let store = Store::open(&dir.join("fukikae.sqlite")).unwrap();
    let lines = [("新しい発見があります。", "Lần nào cũng có điều mới để khám phá."), ("今日は京都の古いお寺に行きました。", "Hôm nay mình đã đến một ngôi chùa cổ ở Kyoto.")].repeat(500);
    for i in 0..50 {
        video(&store, &format!("Bài {i}"), &lines, TrackOrigin::Machine);
    }
    let (first, others) = (api.study(1).unwrap().lines, ["ありがとう", "khong co", "zzzz", "kyoto", "発"]);
    for (i, l) in first.iter().enumerate().take(500) {
        api.save_word(&format!("語{i}"), "ご", "nghĩa", l.id, None).unwrap();
    }
    for typed in others {
        let from = Instant::now();
        let n = api.search(typed, 6).unwrap().lines.len();
        let took = from.elapsed();
        println!("{typed}: {n} Lines in {took:?}");
        assert!(took.as_millis() < 100, "{typed} took {took:?}");
    }
}
