//! Dictation: compare what the learner typed with a Line, by reading (spec 5.10).
use wana_kana::ConvertJapanese;

use crate::analyze::{Analyzer, Word};
use crate::kana::to_hiragana;

/// One chunk of the Line (a Word) and whether the learner got it.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Chunk {
    pub surface: String,
    pub reading: String,
    pub ok: bool,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Checked {
    pub chunks: Vec<Chunk>,
    pub correct: usize,
    pub total: usize,
}

fn kana_only(s: &str) -> String {
    s.chars().filter(|&c| ('\u{3041}'..='\u{309f}').contains(&c) || c == 'ー').collect()
}

/// Hiragana reading of an answer typed in kana, romaji, katakana or kanji. Punctuation and spaces are dropped.
pub fn reading_of(typed: &str, analyzer: &Analyzer) -> String {
    let kana = typed.to_hiragana();
    let words = analyzer.analyze(&kana);
    kana_only(&to_hiragana(&words.iter().map(|w| w.reading.as_str()).collect::<String>()))
}

/// Marks each Word of the Line right when all of its reading appears, in order, in the answer
/// (longest common subsequence of the two readings).
pub fn check(line: &[Word], typed: &str, analyzer: &Analyzer) -> Checked {
    let chunks: Vec<(String, Vec<char>)> = line
        .iter()
        .map(|w| (w.surface.clone(), kana_only(&to_hiragana(&w.reading)).chars().collect::<Vec<_>>()))
        .filter(|(_, r)| !r.is_empty())
        .collect();
    let expected: Vec<char> = chunks.iter().flat_map(|(_, r)| r.iter().copied()).collect();
    let answer: Vec<char> = reading_of(typed, analyzer).chars().collect();
    let matched = lcs_mask(&expected, &answer);

    let mut at = 0;
    let chunks: Vec<Chunk> = chunks
        .into_iter()
        .map(|(surface, r)| {
            let ok = matched[at..at + r.len()].iter().all(|&m| m);
            at += r.len();
            Chunk { surface, reading: r.into_iter().collect(), ok }
        })
        .collect();
    let correct = chunks.iter().filter(|c| c.ok).count();
    Checked { total: chunks.len(), correct, chunks }
}

/// For each char of `a`, whether it is part of a longest common subsequence with `b`.
fn lcs_mask(a: &[char], b: &[char]) -> Vec<bool> {
    let (n, m) = (a.len(), b.len());
    let mut t = vec![vec![0u16; m + 1]; n + 1];
    for i in (0..n).rev() {
        for j in (0..m).rev() {
            t[i][j] = if a[i] == b[j] { t[i + 1][j + 1] + 1 } else { t[i + 1][j].max(t[i][j + 1]) };
        }
    }
    let mut mask = vec![false; n];
    let (mut i, mut j) = (0, 0);
    while i < n && j < m {
        if a[i] == b[j] {
            mask[i] = true;
            i += 1;
            j += 1;
        } else if t[i + 1][j] >= t[i][j + 1] {
            i += 1;
        } else {
            j += 1;
        }
    }
    mask
}
