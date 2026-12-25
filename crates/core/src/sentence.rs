//! Subtitle Lines put back together into the sentences they were cut from.
//!
//! A subtitle shows a few words at a time, so one spoken sentence is often spread over
//! several Lines, and a Line alone may have no subject or no verb. Machine translation
//! needs the whole sentence (ADR 0014).

use std::ops::Range;

/// More Lines than this in one sentence means the end was missed.
const MAX_LINES: usize = 4;
const MAX_CHARS: usize = 120;
/// A silence this long ends a sentence whatever the text says.
const PAUSE_MS: i64 = 1_500;

const CLOSERS: &[char] = &['」', '』', '）', ')', '】', '”', '’', '"', '♪', ' ', '　'];
const TERMINATORS: &[char] = &['。', '！', '？', '!', '?', '．', '…', '♪'];
/// How a sentence ends in captions written without punctuation, as YouTube's own are.
const FINAL: &[&str] = &["です", "ます", "ました", "でした", "ません", "ですか", "ますか", "ですね", "ますね", "ですよ", "ますよ", "よね", "ください", "でしょう", "ましょう"];
/// What follows a quotation inside the same sentence: 「…」って, 「…」と言った.
const AFTER_QUOTE: &[&str] = &["って", "と", "とか", "という", "なんて", "みたい", "の", "は", "が", "を", "に", "も"];

/// One Line as it is said. Documents have no times: both are 0.
#[derive(Debug, Clone, Copy)]
pub struct Said<'a> {
    pub text: &'a str,
    pub start_ms: i64,
    pub end_ms: i64,
}

/// Which Lines belong to one sentence, in order and without gaps.
pub fn sentences(lines: &[Said]) -> Vec<Range<usize>> {
    let mut out = Vec::new();
    let (mut from, mut chars) = (0, 0);
    for (i, line) in lines.iter().enumerate() {
        chars += line.text.chars().count();
        let last = match lines.get(i + 1) {
            None => true,
            Some(next) => {
                ends(line.text, next.text)
                    || next.start_ms - line.end_ms >= PAUSE_MS
                    || i + 1 - from >= MAX_LINES
                    || chars + next.text.chars().count() > MAX_CHARS
            }
        };
        if last {
            out.push(from..i + 1);
            (from, chars) = (i + 1, 0);
        }
    }
    out
}

fn ends(line: &str, next: &str) -> bool {
    let line = line.trim_end();
    let quoted = line.ends_with(['」', '』']);
    if quoted && AFTER_QUOTE.iter().any(|p| next.trim_start().starts_with(p)) {
        return false;
    }
    let bare = line.trim_end_matches(CLOSERS);
    quoted || bare.ends_with(TERMINATORS) || line.ends_with(TERMINATORS) || FINAL.iter().any(|f| bare.ends_with(f))
}
