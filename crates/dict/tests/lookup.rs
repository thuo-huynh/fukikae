use fukikae_dict::{build, Dictionary};
use std::path::PathBuf;

fn dict() -> Dictionary {
    let fx = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures");
    let out = std::env::temp_dir().join(format!("fukikae-dict-{}-{:?}.sqlite", std::process::id(), std::thread::current().id()));
    let _ = std::fs::remove_file(&out);
    build(&fx.join("jmdict.json"), &fx.join("Unihan_Readings.txt"), &out).unwrap();
    Dictionary::open(&out).unwrap()
}

#[test]
fn lookup_by_dictionary_form_and_reading_returns_only_matching_senses() {
    let d = dict();
    let e = d.lookup("行く", "いく").unwrap();
    assert_eq!(e.len(), 1);
    assert_eq!(e[0].senses.len(), 1, "逝く sense does not apply to 行く");
    assert_eq!(e[0].senses[0].glosses, vec!["to go", "to move (towards)"]);
    assert_eq!(e[0].senses[0].pos, vec!["Godan verb - Iku/Yuku special class", "intransitive verb"]);
}

#[test]
fn a_kana_only_lemma_finds_the_kanji_entry() {
    let d = dict();
    let e = d.lookup("きれい", "きれい").unwrap();
    assert_eq!(e[0].senses[0].glosses, vec!["pretty", "clean"]);
    assert_eq!(e[0].headword, "綺麗");
}

#[test]
fn han_viet_is_given_per_kanji_in_capitals() {
    let d = dict();
    assert_eq!(d.han_viet("発見").unwrap(), vec![('発', vec!["PHÁT".to_string()]), ('見', vec!["KIẾN".into(), "HIỆN".into()])]);
    assert_eq!(d.han_viet("お寺").unwrap(), vec![('寺', vec!["TỰ".to_string()])]);
}

#[test]
fn katakana_words_are_found_with_a_hiragana_reading() {
    let d = dict();
    let e = d.lookup("テレビ", "てれび").unwrap();
    assert_eq!(e[0].senses[0].glosses, vec!["television"]);
    assert_eq!(e[0].reading, "テレビ", "shows the dictionary's own spelling");
}
