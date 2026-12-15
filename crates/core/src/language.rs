//! Tells Japanese and Vietnamese subtitle text apart.

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Lang {
    Ja,
    Vi,
}

/// Japanese when more than 30% of letters are kana or CJK ideographs.
/// Vietnamese when at least 5% of Latin letters carry Vietnamese-only marks.
pub fn detect(text: &str) -> Option<Lang> {
    let mut letters = 0usize;
    let mut cjk = 0usize;
    let mut latin = 0usize;
    let mut viet = 0usize;
    for c in text.chars().filter(|c| c.is_alphabetic()) {
        letters += 1;
        if is_cjk(c) {
            cjk += 1;
        } else if c.is_ascii_alphabetic() {
            latin += 1;
        } else if is_vietnamese_letter(c) {
            latin += 1;
            viet += 1;
        }
    }
    if letters == 0 {
        return None;
    }
    if cjk * 10 > letters * 3 {
        Some(Lang::Ja)
    } else if latin > 0 && viet * 20 >= latin {
        Some(Lang::Vi)
    } else {
        None
    }
}

fn is_cjk(c: char) -> bool {
    matches!(c as u32,
        0x3040..=0x30FF   // hiragana, katakana
        | 0x31F0..=0x31FF // katakana extensions
        | 0x3400..=0x4DBF // CJK ext A
        | 0x4E00..=0x9FFF // CJK unified
        | 0xF900..=0xFAFF // compatibility
        | 0xFF66..=0xFF9D // half-width katakana
    ) || c == '々'
}

fn is_vietnamese_letter(c: char) -> bool {
    // Precomposed Latin with diacritics used by Vietnamese, plus đ/Đ.
    matches!(c, 'đ' | 'Đ' | 'ơ' | 'Ơ' | 'ư' | 'Ư' | 'ă' | 'Ă')
        || (0x1EA0..=0x1EF9).contains(&(c as u32))
        || "àáâãèéêìíòóôõùúýÀÁÂÃÈÉÊÌÍÒÓÔÕÙÚÝ".contains(c)
}
