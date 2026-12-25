//! Comparing what the learner types with texts: case, Vietnamese accents and the kind of kana do
//! not matter, and Japanese can be typed in romaji.
use unicode_normalization::{UnicodeNormalization, char::decompose_compatible};
use wana_kana::ConvertJapanese;

/// A text as it is compared. Also reads "đ" as "d". The dots of が and ぱ stay: they make other letters.
pub fn plain(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    plain_into(text, &mut out);
    out
}

/// [`plain`] into a buffer that is used again and again.
fn plain_into(text: &str, out: &mut String) {
    out.clear();
    let mut apart = false;
    for c in text.chars() {
        match c {
            c if c.is_ascii() => out.push(c.to_ascii_lowercase()),
            'đ' | 'Đ' => out.push('d'),
            '\u{3041}'..='\u{3096}' | '\u{4E00}'..='\u{9FFF}' => out.push(c),
            '\u{30A1}'..='\u{30F6}' => out.push(hiragana(c)),
            c => decompose_compatible(c, |d| match d {
                '\u{0300}'..='\u{036F}' => {}
                // Half-width kana and some files keep the dots in a character of their own.
                '\u{3099}' | '\u{309A}' => {
                    apart = true;
                    out.push(d);
                }
                d => out.extend(hiragana(d).to_lowercase()),
            }),
        }
    }
    if apart {
        *out = out.nfc().collect();
    }
}

fn hiragana(c: char) -> char {
    match c {
        '\u{30A1}'..='\u{30F6}' => char::from_u32(c as u32 - 0x60).unwrap_or(c),
        c => c,
    }
}

/// What the learner is looking for.
pub struct Query {
    words: Vec<String>,
    /// The whole query typed in romaji, as hiragana.
    kana: Option<String>,
    buffer: String,
}

impl Query {
    /// `None` when there is nothing to look for.
    pub fn new(typed: &str) -> Option<Query> {
        let text = plain(typed);
        let words: Vec<String> = text.split_whitespace().map(String::from).collect();
        if words.is_empty() {
            return None;
        }
        let joined = words.concat();
        let romaji = joined.len() > 1 && joined.bytes().all(|b| b.is_ascii_lowercase() || b == b'-' || b == b'\'');
        let kana = romaji.then(|| joined.to_hiragana()).filter(|k| k.chars().all(crate::kana::is_kana));
        Some(Query { words, kana, buffer: String::new() })
    }

    /// How well `text` fits: 0 when it starts with the query, 1 when it has every word typed.
    pub fn rank(&mut self, text: &str) -> Option<u8> {
        plain_into(text, &mut self.buffer);
        let b = &self.buffer;
        if b.starts_with(&self.words[0]) && self.words[1..].iter().all(|w| b.contains(w)) {
            return Some(0);
        }
        if self.words.iter().all(|w| b.contains(w)) {
            return Some(1);
        }
        let kana = self.kana.as_ref()?;
        if b.starts_with(kana) { Some(0) } else { b.contains(kana).then_some(1) }
    }

    pub fn matches(&mut self, text: &str) -> bool {
        self.rank(text).is_some()
    }
}
