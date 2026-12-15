//! Expected strings are written by hand from the rules in docs/spec.md 5.3.
//! Notation: words joined by `|`; `role:` prefix (s subject, v verb, f set phrase, p particle),
//! `?` after the role letter marks an uncertain role; `漢[かな]` is furigana on a kanji run.
use fukikae_core::analyze::{Analyzer, notation};
use std::sync::OnceLock;

fn analyzer() -> &'static Analyzer {
    static A: OnceLock<Analyzer> = OnceLock::new();
    A.get_or_init(|| Analyzer::new().expect("dictionary loads"))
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
