use std::sync::OnceLock;

use fukikae_core::analyze::Analyzer;
use fukikae_core::dictation::{check, reading_of};

fn analyzer() -> &'static Analyzer {
    static A: OnceLock<Analyzer> = OnceLock::new();
    A.get_or_init(|| Analyzer::open(std::env::var("FUKIKAE_UNIDIC").unwrap().as_ref()).expect("run scripts/fetch-unidic.sh"))
}

fn line(text: &str) -> Vec<fukikae_core::analyze::Word> {
    analyzer().analyze(text)
}

#[test]
fn kana_answer_scores_full_marks_against_kanji_line() {
    let r = check(&line("庭がとても静かで、きれいでした。"), "にわがとてもしずかで、きれいでした", analyzer());
    assert_eq!((r.correct, r.total), (r.total, r.total));
    assert!(r.total >= 4);
}

#[test]
fn romaji_katakana_and_kanji_answers_are_read_the_same_way() {
    assert_eq!(reading_of("niwa ga シズカ", analyzer()), "にわがしずか");
    assert_eq!(reading_of("庭が、静か！", analyzer()), "にわがしずか");
}

#[test]
fn a_wrong_word_is_marked_and_the_rest_still_counts() {
    let r = check(&line("庭がとても静かで、きれいでした。"), "にわがとてもにぎやかで、きれいでした", analyzer());
    let wrong: Vec<_> = r.chunks.iter().filter(|c| !c.ok).map(|c| c.surface.as_str()).collect();
    assert_eq!(wrong, vec!["静かで"]);
    assert_eq!(r.correct, r.total - 1);
}

#[test]
fn punctuation_is_not_a_chunk_and_empty_answer_scores_zero() {
    let r = check(&line("はい。"), "", analyzer());
    assert_eq!(r.chunks.iter().map(|c| c.surface.as_str()).collect::<Vec<_>>(), vec!["はい"]);
    assert_eq!((r.correct, r.total), (0, 1));
}
