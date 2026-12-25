//! Splits a Japanese Line into Words with furigana, dictionary form and Grammar role.
//!
//! Pipeline: UniDic morphemes -> set phrases -> word grouping -> roles.

use std::borrow::Cow;
use std::path::Path;

use lindera::dictionary::load_dictionary;
use lindera::mode::Mode;
use lindera::segmenter::Segmenter;

use crate::kana::{is_kana, to_hiragana};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Role {
    Subject,
    Verb,
    SetPhrase,
    Particle,
}

/// A piece of a Word's surface: kana stays as is, a kanji run carries its reading.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RubyPart {
    pub text: String,
    pub reading: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Word {
    pub surface: String,
    /// Hiragana reading of the surface as written in the Line.
    pub reading: String,
    /// Dictionary form used for Lookup and Saved words.
    pub lemma: String,
    /// Hiragana reading of the dictionary form.
    pub lemma_reading: String,
    pub role: Option<Role>,
    pub uncertain: bool,
    pub ruby: Vec<RubyPart>,
    /// Head is a noun or pronoun (can be a subject).
    pub noun: bool,
    /// Noun that works as a time adverb (今日, 朝, 秋).
    pub time_like: bool,
}

/// One UniDic morpheme with the columns we use.
#[derive(Debug, Clone)]
struct Morph {
    surface: String,
    pos: [String; 4],
    reading: String,
    base: String,
    base_reading: String,
    /// UniDic lemma, often in kanji even when written in kana (出来る, 見る).
    lemma_kanji: String,
    ruby: Vec<RubyPart>,
}

impl Morph {
    fn is(&self, pos1: &str) -> bool {
        self.pos[0] == pos1
    }
}

pub struct Analyzer {
    segmenter: Segmenter,
}

impl Analyzer {
    /// Opens lindera's UniDic folder. The big files are mapped, not read, so this is quick.
    pub fn open(unidic: &Path) -> Result<Self, String> {
        let dictionary = load_dictionary(&unidic.to_string_lossy()).map_err(|e| e.to_string())?;
        Ok(Analyzer { segmenter: Segmenter::new(Mode::Normal, dictionary, None) })
    }

    pub fn analyze(&self, text: &str) -> Vec<Word> {
        let morphs = self.morphs(text);
        group(&morphs)
    }

    /// Byte positions where a phrase (文節) starts: a content word and everything that leans
    /// on it, so that text can be broken there without tearing a word or its particle off.
    pub fn phrase_starts(&self, text: &str) -> Vec<usize> {
        let morphs = self.morphs(text);
        let mut out = Vec::new();
        let mut at = 0;
        for (i, m) in morphs.iter().enumerate() {
            if i > 0 && starts_phrase(&morphs[i - 1], m) {
                out.push(at);
            }
            at += m.surface.len();
        }
        out
    }

    fn morphs(&self, text: &str) -> Vec<Morph> {
        let Ok(mut tokens) = self.segmenter.segment(Cow::Borrowed(text)) else { return Vec::new() };
        tokens
            .iter_mut()
            .map(|t| {
                let d: Vec<String> = t.details().iter().map(|s| s.to_string()).collect();
                let surface = t.surface.as_ref().to_string();
                let col = |i: usize| d.get(i).filter(|s| s.as_str() != "*").cloned().unwrap_or_default();
                let lform = to_hiragana(&col(6));
                let base = if col(10).is_empty() { surface.clone() } else { col(10) };
                let pron = to_hiragana(&col(9));
                let reading = surface_reading(&surface, &pron, &base, &lform);
                let ruby = split_ruby(&surface, &reading);
                Morph {
                    pos: [col(0), col(1), col(2), col(3)],
                    base_reading: if is_all_kana(&base) { to_hiragana(&base) } else { lform },
                    lemma_kanji: col(7),
                    surface,
                    reading,
                    base,
                    ruby,
                }
            })
            .collect()
    }
}

fn starts_phrase(before: &Morph, m: &Morph) -> bool {
    let opens = |x: &Morph| x.pos[1] == "括弧開";
    if opens(before) || before.is("接頭辞") {
        return false;
    }
    if opens(m) {
        return true;
    }
    let leans = ["助詞", "助動詞", "接尾辞", "補助記号", "空白"].iter().any(|p| m.is(p));
    // いる, こと, もの, つく: helpers that finish the phrase before them.
    let helper = m.pos[1] == "非自立可能" && m.is("動詞") && !before.is("補助記号");
    let formal_noun = matches!(m.surface.as_str(), "こと" | "もの" | "ところ" | "わけ" | "はず" | "ため" | "よう" | "とき") && !before.is("補助記号");
    // について, によって, にとって: a particle made of a verb.
    let compound_particle = before.surface == "に" && matches!(m.surface.as_str(), "つい" | "よっ" | "より" | "とっ" | "対し" | "関し" | "おい" | "かけ");
    let compound = m.is("名詞") && (before.is("名詞") || before.is("接尾辞"));
    !(leans || helper || formal_noun || compound_particle || compound)
}

fn is_all_kana(s: &str) -> bool {
    s.chars().all(|c| is_kana(c) || !c.is_alphabetic())
}

/// Reading of the surface: kana as written; else UniDic's pronunciation when it has no
/// long-vowel mark; else the dictionary-form reading re-applied to the surface's kanji.
fn surface_reading(surface: &str, pron: &str, base: &str, base_reading: &str) -> String {
    if is_all_kana(surface) {
        return to_hiragana(surface);
    }
    if !pron.is_empty() && !pron.contains('ー') {
        return pron.to_string();
    }
    // Map the base's kanji runs to readings, then rebuild the surface from them.
    let base_parts = split_ruby(base, base_reading);
    let mut kanji_readings = base_parts.iter().filter_map(|p| p.reading.as_deref());
    let mut out = String::new();
    for (run, kanji) in runs(surface) {
        if kanji {
            match kanji_readings.next() {
                Some(r) => out.push_str(r),
                None => return base_reading.to_string(),
            }
        } else {
            out.push_str(&to_hiragana(&run));
        }
    }
    out
}

/// Splits text into alternating runs of kanji (true) and kana/other (false).
fn runs(text: &str) -> Vec<(String, bool)> {
    let mut out: Vec<(String, bool)> = Vec::new();
    for c in text.chars() {
        let k = is_kanji(c);
        match out.last_mut() {
            Some((s, kk)) if *kk == k => s.push(c),
            _ => out.push((c.to_string(), k)),
        }
    }
    out
}

fn is_kanji(c: char) -> bool {
    matches!(c as u32, 0x3400..=0x4DBF | 0x4E00..=0x9FFF | 0xF900..=0xFAFF) || c == '々' || c == 'ヶ'
}

/// Gives each kanji run of `surface` its part of `reading`, using kana runs as anchors.
/// Falls back to one reading over the whole word when the anchors don't line up.
pub(crate) fn split_ruby(surface: &str, reading: &str) -> Vec<RubyPart> {
    let parts = runs(surface);
    if reading.is_empty() || !parts.iter().any(|(_, k)| *k) {
        return vec![RubyPart { text: surface.to_string(), reading: None }];
    }
    let reading: Vec<char> = reading.chars().collect();
    let mut out = Vec::new();
    if align(&parts, 0, &reading, 0, &mut out) {
        return out;
    }
    vec![RubyPart { text: surface.to_string(), reading: Some(reading.iter().collect()) }]
}

fn align(parts: &[(String, bool)], i: usize, reading: &[char], at: usize, out: &mut Vec<RubyPart>) -> bool {
    if i == parts.len() {
        return at == reading.len();
    }
    let (text, kanji) = &parts[i];
    if !kanji {
        let kana: Vec<char> = to_hiragana(text).chars().collect();
        if reading.len() >= at + kana.len() && reading[at..at + kana.len()] == kana[..] {
            out.push(RubyPart { text: text.clone(), reading: None });
            if align(parts, i + 1, reading, at + kana.len(), out) {
                return true;
            }
            out.pop();
        }
        return false;
    }
    // A kanji run takes at least one kana; try shortest first.
    for end in at + 1..=reading.len() {
        out.push(RubyPart { text: text.clone(), reading: Some(reading[at..end].iter().collect()) });
        if align(parts, i + 1, reading, end, out) {
            return true;
        }
        out.pop();
    }
    false
}

impl Word {
    /// The same Word with a learner's Reading correction applied.
    pub fn with_reading(mut self, reading: &str) -> Word {
        self.ruby = split_ruby(&self.surface, reading);
        self.reading = reading.to_string();
        self
    }
}

// ---------- grouping ----------

fn group(m: &[Morph]) -> Vec<Word> {
    let mut words = Vec::new();
    let mut i = 0;
    while i < m.len() {
        if let Some((len, uncertain)) = set_phrase_at(m, i) {
            let mut w = make_word(&m[i..i + len], Some(Role::SetPhrase));
            w.uncertain = uncertain;
            words.push(w);
            i += len;
            continue;
        }
        let (len, role) = word_at(m, i);
        words.push(make_word(&m[i..i + len], role));
        i += len;
    }
    mark_subjects(&mut words);
    words
}

/// One element of a set-phrase pattern: a surface, or any form of a dictionary word.
enum Pat {
    S(&'static str),
    L(&'static str),
}
use Pat::{L, S};

struct SetPhrase {
    pats: &'static [Pat],
    /// Also matches a literal reading, so the highlight may be wrong.
    uncertain: bool,
}

/// Longest patterns first. Kept as data so the list can grow without code changes.
const SET_PHRASES: &[SetPhrase] = &[
    SetPhrase { pats: &[S("こと"), S("が"), L("出来る")], uncertain: false },
    SetPhrase { pats: &[S("かも"), S("しれ")], uncertain: false },
    SetPhrase { pats: &[S("な"), S("ん"), S("です")], uncertain: false },
    SetPhrase { pats: &[S("な"), S("の"), S("です")], uncertain: false },
    SetPhrase { pats: &[S("と"), L("思う")], uncertain: false },
    SetPhrase { pats: &[S("そう"), S("です")], uncertain: false },
    SetPhrase { pats: &[S("て"), L("見る")], uncertain: false },
    SetPhrase { pats: &[S("実"), S("は")], uncertain: false },
    SetPhrase { pats: &[S("の"), S("で")], uncertain: false },
    SetPhrase { pats: &[S("の"), S("に")], uncertain: false },
    SetPhrase { pats: &[S("の"), S("は")], uncertain: true },
];

fn set_phrase_at(m: &[Morph], i: usize) -> Option<(usize, bool)> {
    for sp in SET_PHRASES {
        let n = sp.pats.len();
        if i + n > m.len() {
            continue;
        }
        let ok = sp.pats.iter().zip(&m[i..i + n]).all(|(p, x)| match p {
            S(s) => x.surface == *s,
            L(l) => x.lemma_kanji == *l || x.base == *l,
        });
        if ok {
            // A phrase ending in a verb carries its conjugation: と思っています.
            let ends_in_verb = m[i + n - 1].is("動詞");
            let tail = if ends_in_verb { verb_tail(m, i + n) } else { 0 };
            return Some((n + tail, sp.uncertain));
        }
    }
    None
}

/// A noun word right before が is the subject. Before は it is probably the subject
/// (uncertain), unless the sentence already has a が subject or the noun is a time word.
fn mark_subjects(words: &mut [Word]) {
    let has_ga = (1..words.len()).any(|i| words[i].surface == "が" && words[i - 1].noun);
    for i in 1..words.len() {
        if words[i].role != Some(Role::Particle) || !words[i - 1].noun || words[i - 1].role.is_some() {
            continue;
        }
        match words[i].surface.as_str() {
            "が" => words[i - 1].role = Some(Role::Subject),
            "は" if !has_ga && !words[i - 1].time_like => {
                words[i - 1].role = Some(Role::Subject);
                words[i - 1].uncertain = true;
            }
            _ => {}
        }
    }
}

/// How many morphemes from `i` form one word, and its role before sentence-level rules.
fn word_at(m: &[Morph], i: usize) -> (usize, Option<Role>) {
    let first = &m[i];
    if first.is("動詞") {
        return (1 + verb_tail(m, i + 1), Some(Role::Verb));
    }
    if first.is("形容詞") || first.is("形状詞") {
        return (1 + verb_tail(m, i + 1), None);
    }
    if first.is("接頭辞") && i + 1 < m.len() && m[i + 1].is("名詞") {
        return (2 + suffixes(m, i + 2), None);
    }
    if first.is("名詞") {
        return (1 + suffixes(m, i + 1), None);
    }
    if first.is("助詞") {
        return (1, Some(Role::Particle));
    }
    (1, None)
}

/// Auxiliaries and helper verbs that conjugate a predicate: ます, た, ない, て+いる, ...
fn verb_tail(m: &[Morph], mut i: usize) -> usize {
    let start = i;
    while i < m.len() {
        let x = &m[i];
        let te = x.is("助詞") && x.pos[1] == "接続助詞" && (x.surface == "て" || x.surface == "で");
        let helper = x.is("動詞") && x.pos[1] == "非自立可能" && i > start && te_before(m, i);
        if x.is("助動詞") || helper || (te && i + 1 < m.len() && m[i + 1].is("動詞") && m[i + 1].pos[1] == "非自立可能") {
            i += 1;
        } else {
            break;
        }
    }
    i - start
}

fn te_before(m: &[Morph], i: usize) -> bool {
    i > 0 && (m[i - 1].surface == "て" || m[i - 1].surface == "で")
}

/// Counters and suffixes that belong to the noun before them: 三 + 回 + 目.
fn suffixes(m: &[Morph], mut i: usize) -> usize {
    let start = i;
    while i < m.len() {
        let x = &m[i];
        let counter = x.is("名詞") && x.pos[2] == "助数詞可能" && i > 0 && m[i - 1].pos[1] == "数詞";
        if x.is("接尾辞") || counter {
            i += 1;
        } else {
            break;
        }
    }
    i - start
}

fn make_word(ms: &[Morph], role: Option<Role>) -> Word {
    let head = &ms[0];
    let lemma_morph = if head.is("接頭辞") && ms.len() > 1 { None } else { Some(head) };
    let surface: String = ms.iter().map(|x| x.surface.as_str()).collect();
    let reading: String = ms.iter().map(|x| x.reading.as_str()).collect();
    let mut ruby: Vec<RubyPart> = Vec::new();
    for part in ms.iter().flat_map(|x| x.ruby.iter().cloned()) {
        match (ruby.last_mut(), &part.reading) {
            (Some(last), None) if last.reading.is_none() => last.text.push_str(&part.text),
            _ => ruby.push(part),
        }
    }
    let (lemma, lemma_reading) = match lemma_morph {
        Some(h) if ms.len() == 1 || h.is("動詞") || h.is("形容詞") || h.is("形状詞") => (h.base.clone(), h.base_reading.clone()),
        _ => (surface.clone(), reading.clone()),
    };
    let noun_head = ms.iter().find(|x| !x.is("接頭辞")).unwrap_or(head);
    let noun = noun_head.is("名詞") || noun_head.is("代名詞");
    let time_like = noun_head.pos[2] == "副詞可能";
    Word { surface, reading, lemma, lemma_reading, role, uncertain: false, ruby, noun, time_like }
}

// ---------- notation for tests and debugging ----------

/// Compact form used by tests: `s:庭[にわ]|p:が|...`.
pub fn notation(words: &[Word]) -> String {
    words
        .iter()
        .map(|w| {
            let mut s = String::new();
            if let Some(r) = w.role {
                s.push(match r {
                    Role::Subject => 's',
                    Role::Verb => 'v',
                    Role::SetPhrase => 'f',
                    Role::Particle => 'p',
                });
                if w.uncertain {
                    s.push('?');
                }
                s.push(':');
            }
            for p in &w.ruby {
                s.push_str(&p.text);
                if let Some(r) = &p.reading {
                    s.push('[');
                    s.push_str(r);
                    s.push(']');
                }
            }
            s
        })
        .collect::<Vec<_>>()
        .join("|")
}
