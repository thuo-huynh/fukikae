//! Timed pieces of speech become Lines that end where a sentence or a phrase does.
use fukikae_core::analyze::Analyzer;
use fukikae_core::lines::{rough_phrases, LineBuilder, Piece, MAX_CHARS};
use fukikae_core::subtitle::Cue;
use std::sync::OnceLock;

fn analyzer() -> &'static Analyzer {
    static A: OnceLock<Analyzer> = OnceLock::new();
    A.get_or_init(|| Analyzer::open(std::env::var("FUKIKAE_UNIDIC").unwrap().as_ref()).expect("run scripts/fetch-unidic.sh"))
}

/// One piece per character, 100 ms each, starting at `at`.
fn speak(text: &str, at: u64) -> Vec<Piece> {
    text.chars().enumerate().map(|(i, c)| Piece { text: c.to_string(), start_ms: at + i as u64 * 100, end_ms: at + i as u64 * 100 + 100 }).collect()
}

fn build(pieces: Vec<Piece>) -> Vec<Cue> {
    let phrases = |t: &str| analyzer().phrase_starts(t);
    let mut b = LineBuilder::default();
    let mut out: Vec<Cue> = pieces.into_iter().flat_map(|p| b.push(p, &phrases)).collect();
    out.extend(b.finish(&phrases));
    out
}

fn texts(cues: &[Cue]) -> Vec<&str> {
    cues.iter().map(|c| c.text.as_str()).collect()
}

#[test]
fn each_sentence_is_a_line_with_its_own_times() {
    let lines = build(speak("今日は暑いですね。海に行きましょう！", 2_000));
    assert_eq!(lines, [
        Cue { start_ms: 2_000, end_ms: 2_900, text: "今日は暑いですね。".into() },
        Cue { start_ms: 2_900, end_ms: 3_800, text: "海に行きましょう！".into() },
    ]);
}

#[test]
fn a_sentence_is_handed_over_as_soon_as_the_next_one_starts() {
    let mut b = LineBuilder::default();
    let phrases = |t: &str| analyzer().phrase_starts(t);
    let early: Vec<Cue> = speak("はい。そ", 0).into_iter().flat_map(|p| b.push(p, &phrases)).collect();
    assert_eq!(texts(&early), ["はい。"]);
}

#[test]
fn a_closing_bracket_stays_with_its_sentence_and_a_quote_with_its_verb() {
    assert_eq!(texts(&build(speak("「早く来て。」と言った。「うん。」次の日。", 0))), ["「早く来て。」と言った。", "「うん。」", "次の日。"]);
}

#[test]
fn a_long_pause_ends_a_line_without_punctuation() {
    let mut p = speak("おはよう", 0);
    p.extend(speak("元気", 2_000));
    assert_eq!(texts(&build(p)), ["おはよう", "元気"]);
}

#[test]
fn a_pause_inside_a_word_does_not_tear_it() {
    let mut p = speak("家にあったトウ", 0);
    p.extend(speak("モロコシで猛特訓", 1_800));
    assert_eq!(texts(&build(p)), ["家にあったトウモロコシで猛特訓"]);
}

#[test]
fn a_first_sound_timed_before_the_pause_goes_with_its_word() {
    let mut p = speak("次につながる披", 0);
    p.extend(speak("露した曲も", 3_000));
    let lines = build(p);
    assert_eq!(texts(&lines), ["次につながる", "披露した曲も"]);
    assert!(lines[1].start_ms >= 2_800, "{}", lines[1].start_ms);
}

#[test]
fn a_long_sentence_is_not_broken_between_no_and_its_noun() {
    let lines = build(speak("きのうの夜ごろに駅前の店で警察官の制服を着た男がもう一人に大声でどなって", 0));
    assert!(lines.len() > 1);
    assert!(lines.iter().all(|l| !l.text.ends_with('の')), "{:?}", texts(&lines));
}

#[test]
fn a_long_sentence_breaks_after_a_comma_near_its_middle() {
    let lines = build(speak("昨日は友達と一緒に新しくできた店に行ったので、今日は家でゆっくり本を読むつもりです。", 0));
    assert_eq!(texts(&lines), ["昨日は友達と一緒に新しくできた店に行ったので、", "今日は家でゆっくり本を読むつもりです。"]);
    assert_eq!(lines[0].end_ms, lines[1].start_ms);
}

#[test]
fn a_long_sentence_without_commas_never_breaks_inside_a_word_or_before_a_particle() {
    let text = "日本で暮らしている外国人が毎日の生活の中で困っていることについて皆さんと一緒に考えてみたいと思っています";
    let lines = build(speak(text, 0));
    assert_eq!(texts(&lines).concat(), text);
    let starts = analyzer().phrase_starts(text);
    let mut at = 0;
    for l in &lines {
        assert!(l.text.chars().count() <= MAX_CHARS, "{}", l.text);
        assert!(l.text.chars().count() >= 8, "{}", l.text);
        assert!(at == 0 || starts.contains(&at), "breaks before {}", l.text);
        at += l.text.len();
    }
    assert!(!lines.iter().any(|l| l.text.ends_with("につい")));
}

#[test]
fn phrases_start_at_content_words() {
    let text = "困っていることについて新しい日本語学校で考えてみたい";
    let mut cuts = analyzer().phrase_starts(text);
    cuts.push(text.len());
    let mut from = 0;
    let parts: Vec<&str> = cuts.iter().map(|&c| { let s = &text[from..c]; from = c; s }).filter(|s| !s.is_empty()).collect();
    assert_eq!(parts, ["困っていることについて", "新しい", "日本語学校で", "考えてみたい"]);
}

#[test]
fn without_unidic_a_break_comes_where_kana_gives_way_to_kanji() {
    let text = "友達と学校に行く";
    let starts: Vec<&str> = rough_phrases(text).into_iter().map(|i| &text[i..]).collect();
    assert_eq!(starts, ["学校に行く", "行く"]);
}

#[test]
fn nothing_but_punctuation_is_no_line() {
    assert!(build(speak("。、…", 0)).is_empty());
}
