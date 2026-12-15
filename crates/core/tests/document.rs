use fukikae_core::document::{is_vertical, split_lines};

#[test]
fn sentences_split_after_japanese_terminators() {
    assert_eq!(
        split_lines("今日は晴れです。散歩に行きましょう！どこへ行く？"),
        vec!["今日は晴れです。", "散歩に行きましょう！", "どこへ行く？"]
    );
}

#[test]
fn closing_quote_stays_with_its_sentence() {
    assert_eq!(split_lines("「行くよ。」と彼は言った。"), vec!["「行くよ。」", "と彼は言った。"]);
}

#[test]
fn hard_wrapped_lines_join_and_blank_lines_end_a_paragraph() {
    assert_eq!(
        split_lines("吾輩は猫で\nある。名前はまだ無い\n\n  どこで生れたか  \r\nとんと見当がつかぬ"),
        vec!["吾輩は猫である。", "名前はまだ無い", "どこで生れたかとんと見当がつかぬ"]
    );
}

#[test]
fn latin_words_across_a_wrap_keep_a_space() {
    assert_eq!(split_lines("I like\nNHK news."), vec!["I like NHK news."]);
}

#[test]
fn empty_text_has_no_lines() {
    assert!(split_lines(" \n\n\t").is_empty());
}

#[test]
fn glyphs_stepping_down_a_column_read_as_vertical() {
    // x stays, y goes down: one column, then the next column to the left.
    let col = |x: f32| (0..8).map(move |i| (x, 700.0 - 12.0 * i as f32));
    let pts: Vec<_> = col(500.0).chain(col(480.0)).collect();
    assert!(is_vertical(&pts));
}

#[test]
fn glyphs_stepping_right_along_a_row_read_as_horizontal() {
    let row = |y: f32| (0..8).map(move |i| (50.0 + 12.0 * i as f32, y));
    let pts: Vec<_> = row(700.0).chain(row(680.0)).collect();
    assert!(!is_vertical(&pts));
}
