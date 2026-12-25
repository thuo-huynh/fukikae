//! Groups timed pieces of recognized speech into Lines that end where a sentence or a
//! phrase does, never inside a word.

use crate::subtitle::Cue;

/// Longer sentences are broken into several Lines.
pub const MAX_CHARS: usize = 30;
/// No Line made by breaking a sentence is shorter than this.
const MIN_CHARS: usize = 8;
/// A pause this long ends a Line even without punctuation, if a phrase ends there too:
/// people also stop to think inside a word.
const PAUSE_MS: u64 = 700;
/// Nobody pauses this long inside a word.
const LONG_PAUSE_MS: u64 = 3_000;

/// Some recognized text, from part of a word to a few words, with when it is said.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Piece {
    pub text: String,
    pub start_ms: u64,
    pub end_ms: u64,
}

/// Takes Pieces in order and gives back each Line as soon as it is complete.
/// `phrases` gives the byte positions where a phrase starts in a text.
#[derive(Debug, Default)]
pub struct LineBuilder {
    chars: Vec<TimedChar>,
}

#[derive(Debug, Clone, Copy)]
struct TimedChar {
    c: char,
    start_ms: u64,
    end_ms: u64,
}

impl LineBuilder {
    pub fn push(&mut self, piece: Piece, phrases: &dyn Fn(&str) -> Vec<usize>) -> Vec<Cue> {
        let mut out = Vec::new();
        let n = piece.text.chars().count() as u64;
        let span = piece.end_ms.saturating_sub(piece.start_ms);
        for (i, c) in piece.text.chars().enumerate() {
            let i = i as u64;
            let next = TimedChar { c, start_ms: piece.start_ms + span * i / n, end_ms: piece.start_ms + span * (i + 1) / n };
            if self.ends_before(next) {
                out.extend(self.finish(phrases));
            }
            self.chars.push(next);
        }
        out
    }

    /// The Lines of whatever is still waiting for its end.
    pub fn finish(&mut self, phrases: &dyn Fn(&str) -> Vec<usize>) -> Vec<Cue> {
        let mut sentence = std::mem::take(&mut self.chars);
        let text: String = sentence.iter().map(|t| t.c).collect();
        let starts = phrases(&text);
        // Phrase starts as character positions.
        let cuts: Vec<usize> = text.char_indices().enumerate().filter(|(_, (byte, _))| starts.contains(byte)).map(|(i, _)| i).collect();
        // A word's first sound is sometimes timed right before a pause and the rest after it.
        for &c in &cuts {
            if c + 1 < sentence.len() && !cuts.contains(&(c + 1)) && pause(&sentence, c + 1) >= PAUSE_MS {
                let long = sentence[c].end_ms - sentence[c].start_ms;
                let end_ms = sentence[c + 1].start_ms;
                sentence[c] = TimedChar { start_ms: end_ms - long.min(PAUSE_MS), end_ms, ..sentence[c] };
            }
        }
        let mut out = Vec::new();
        let mut from = 0;
        for &cut in cuts.iter().filter(|&&c| c > 0 && pause(&sentence, c) >= PAUSE_MS) {
            split(&sentence[from..cut], from, &cuts, &mut out);
            from = cut;
        }
        split(&sentence[from..], from, &cuts, &mut out);
        out
    }

    fn ends_before(&self, next: TimedChar) -> bool {
        let Some(last) = self.chars.last() else { return false };
        if is_closing(next.c) || is_sentence_end(next.c) {
            return false;
        }
        if next.start_ms.saturating_sub(last.end_ms) >= LONG_PAUSE_MS {
            return true;
        }
        let before_brackets = self.chars.iter().rev().find(|t| !is_closing(t.c));
        let quoted = is_closing(last.c) && matches!(next.c, 'と' | 'っ' | 'て');
        before_brackets.is_some_and(|t| is_sentence_end(t.c)) && !quoted
    }
}

/// The silence before the character at `at`.
fn pause(part: &[TimedChar], at: usize) -> u64 {
    part[at].start_ms.saturating_sub(part[at - 1].end_ms)
}

fn is_sentence_end(c: char) -> bool {
    matches!(c, '。' | '？' | '！' | '?' | '!')
}

fn is_closing(c: char) -> bool {
    matches!(c, '」' | '』' | '）' | ')' | '”')
}

/// Breaks `part`, which starts at `from` in its sentence, until every Line fits.
fn split(part: &[TimedChar], from: usize, cuts: &[usize], out: &mut Vec<Cue>) {
    if part.len() > MAX_CHARS {
        let middle = part.len() as i64 / 2;
        let best = cuts
            .iter()
            .filter_map(|&c| c.checked_sub(from))
            .filter(|&c| c >= MIN_CHARS && c + MIN_CHARS <= part.len())
            .min_by_key(|&c| {
                let ending = match part[c - 1].c {
                    '、' => -1_000,
                    // What follows の belongs to it.
                    'の' => 400,
                    _ => 0,
                };
                (c as i64 - middle).abs() * 100 + ending - pause(part, c).min(500) as i64 * 2
            });
        if let Some(cut) = best {
            split(&part[..cut], from, cuts, out);
            split(&part[cut..], from + cut, cuts, out);
            return;
        }
    }
    let text: String = part.iter().map(|t| t.c).collect();
    let text = text.trim();
    if let (Some(first), Some(last)) = (part.first(), part.last())
        && text.chars().any(char::is_alphanumeric)
    {
        out.push(Cue { start_ms: first.start_ms, end_ms: last.end_ms.max(first.start_ms), text: text.to_string() });
    }
}

/// Phrase starts guessed from the script alone, for when UniDic is not there yet: where
/// hiragana gives way to something else, and after a comma.
pub fn rough_phrases(text: &str) -> Vec<usize> {
    let hiragana = |c: char| ('\u{3041}'..='\u{309F}').contains(&c);
    text.char_indices()
        .zip(text.char_indices().skip(1))
        .filter(|((_, a), (_, b))| *a == '、' || (hiragana(*a) && !hiragana(*b) && b.is_alphanumeric()))
        .map(|(_, (i, _))| i)
        .collect()
}
