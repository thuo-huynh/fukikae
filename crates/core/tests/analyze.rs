//! Expected strings are written by hand from the rules in docs/spec.md 5.3.
//! Notation: words joined by `|`; `role:` prefix (s subject, v verb, f set phrase, p particle),
//! `?` after the role letter marks an uncertain role; `漢[かな]` is furigana on a kanji run.
use fukikae_core::analyze::{Analyzer, notation};
use std::sync::OnceLock;

fn analyzer() -> &'static Analyzer {
    static A: OnceLock<Analyzer> = OnceLock::new();
    A.get_or_init(|| Analyzer::open(std::env::var("FUKIKAE_UNIDIC").unwrap().as_ref()).expect("run scripts/fetch-unidic.sh"))
}

fn check(text: &str, expected: &str) {
    assert_eq!(notation(&analyzer().analyze(text)), expected, "for {text}");
}

#[test]
fn verb_chain_is_one_word_with_furigana_on_its_kanji() {
    check("今日は京都の古いお寺に行きました。",
          "今日[きょう]|p:は|京都[きょうと]|p:の|古[ふる]い|お寺[てら]|p:に|v:行[い]きました|。");
}

#[test]
fn noun_before_ga_is_subject_and_node_is_a_set_phrase() {
    check("朝早く行ったので、人が少なかったです。",
          "朝[あさ]|早[はや]く|v:行[い]った|f:ので|、|s:人[ひと]|p:が|少[すく]なかったです|。");
}

#[test]
fn na_adjective_with_copula_is_one_word_without_role() {
    check("庭がとても静かで、きれいでした。",
          "s:庭[にわ]|p:が|とても|静[しず]かで|、|きれいでした|。");
}

#[test]
fn uncertain_set_phrase_and_counters_stay_together() {
    check("実は、ここに来るのは三回目なんです。",
          "f:実[じつ]は|、|ここ|p:に|v:来[く]る|f?:のは|三[さん]回[かい]目[め]|f:なんです|。");
}

#[test]
fn set_phrase_ending_in_a_verb_carries_its_conjugation_and_wa_subject_is_uncertain() {
    check("次は秋に来たいと思っています。",
          "s?:次[つぎ]|p:は|秋[あき]|p:に|v:来[き]たい|f:と思[おも]っています|。");
}

fn lemma_of(text: &str, surface: &str) -> (String, String) {
    let w = analyzer().analyze(text).into_iter().find(|w| w.surface == surface).expect("word present");
    (w.lemma, w.lemma_reading)
}

#[test]
fn conjugated_forms_share_one_dictionary_form() {
    let want = ("行く".to_string(), "いく".to_string());
    assert_eq!(lemma_of("お寺に行きました。", "行きました"), want);
    assert_eq!(lemma_of("朝早く行ったので", "行った"), want);
    assert_eq!(lemma_of("きれいでした。", "きれいでした"), ("きれい".into(), "きれい".into()));
    assert_eq!(lemma_of("お寺に行きました。", "お寺"), ("お寺".into(), "おてら".into()));
}

#[test]
fn a_reading_correction_replaces_the_furigana() {
    let words = analyzer().analyze("今日は");
    let fixed = words[0].clone().with_reading("こんにち");
    assert_eq!(notation(&[fixed]), "今日[こんにち]");
}

#[test]
fn ruby_without_a_reading_is_left_off() {
    use fukikae_core::analyze::RubyPart;
    let w = analyzer().analyze("庭")[0].clone().with_reading("");
    assert_eq!(w.ruby, vec![RubyPart { text: "庭".into(), reading: None }]);
}
