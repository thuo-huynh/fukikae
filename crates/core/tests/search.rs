use fukikae_core::search::{Query, plain};

fn finds(typed: &str, text: &str) -> bool {
    Query::new(typed).unwrap().matches(text)
}

#[test]
fn vietnamese_is_found_without_accents_or_case() {
    assert_eq!(plain("Khám PHÁ Đường phố"), "kham pha duong pho");
    assert!(finds("duong pho", "Đường phố"));
    assert!(finds("ĐƯỜNG", "con đường"));
    assert!(finds("pho duong", "Đường phố"), "words may come in any order");
    assert!(!finds("duong xa", "Đường phố"));
    // The same letter written with separate accents.
    assert_eq!(plain("a\u{0302}\u{0301}"), plain("ấ"));
}

#[test]
fn hiragana_katakana_and_romaji_find_the_same_word() {
    for typed in ["はっけん", "ハッケン", "ﾊｯｹﾝ", "hakken", "Hakken"] {
        assert!(finds(typed, "はっけん"), "{typed}");
        assert!(finds(typed, "新しいハッケン"), "{typed}");
    }
    assert!(finds("発見", "新しい発見があります。"));
}

#[test]
fn the_dots_of_kana_make_another_letter() {
    assert!(!finds("か", "が"));
    assert_eq!(plain("か\u{3099}"), "が");
    assert_eq!(plain("ﾊﾟﾝ"), "ぱん");
}

#[test]
fn blank_input_looks_for_nothing() {
    assert!(Query::new("  　 ").is_none());
}

#[test]
fn texts_that_start_with_the_query_rank_first() {
    let mut q = Query::new("kyo").unwrap();
    assert_eq!(q.rank("きょうと"), Some(0));
    assert_eq!(q.rank("とうきょう"), Some(1));
    assert_eq!(q.rank("奈良"), None);
}
