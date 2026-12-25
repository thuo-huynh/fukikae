use fukikae_core::sentence::{sentences, Said};

/// Lines said one right after another, a second each.
fn said<'a>(texts: &[&'a str]) -> Vec<Said<'a>> {
    texts.iter().enumerate().map(|(i, &text)| Said { text, start_ms: i as i64 * 1000, end_ms: (i as i64 + 1) * 1000 }).collect()
}

#[test]
fn lines_are_joined_until_the_sentence_ends() {
    let lines = said(&["元気ですか？", "今日のエピソードでは、", "「自然な日本語って何？」ということについて", "考えてみたいなと思っています。", "でもね、", "大丈夫です。"]);
    assert_eq!(sentences(&lines), [0..1, 1..4, 4..6]);
}

#[test]
fn a_quotation_goes_on_when_the_next_line_refers_to_it() {
    assert_eq!(sentences(&said(&["「不自然な日本語は恥ずかしい」", "って思ってますよね？"])), std::slice::from_ref(&(0..2)));
    assert_eq!(sentences(&said(&["「早く話せるようになりたい！」", "でもね、"])), [0..1, 1..2]);
}

#[test]
fn captions_without_punctuation_end_at_the_polite_verb() {
    assert_eq!(sentences(&said(&["今日は京都の", "お寺に行きました", "庭がとても", "きれいでした"])), [0..2, 2..4]);
}

#[test]
fn a_long_silence_ends_a_sentence() {
    let mut lines = said(&["それで", "昨日の話"]);
    (lines[1].start_ms, lines[1].end_ms) = (9_000, 10_000);
    assert_eq!(sentences(&lines), [0..1, 1..2]);
}

#[test]
fn an_end_never_found_does_not_swallow_the_whole_video() {
    let got = sentences(&said(&["あの"; 10]));
    assert_eq!(got, [0..4, 4..8, 8..10]);
    assert!(sentences(&[]).is_empty());
}
