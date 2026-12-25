//! What the Model is asked, and how its answer is cut back into Lines.
//!
//! The wording follows Hy-MT2's own templates (background, style, delimiters), which it was
//! trained on. `|` is the one delimiter it reliably keeps in place: with `‖` or a line break
//! it merged a quarter of the sentences into one piece.

/// How the Vietnamese should sound.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Tone {
    /// Somebody talking: videos.
    Spoken,
    /// Written text: PDF and pasted text.
    Written,
}

const BAR: char = '|';

/// Asks for the Vietnamese of one sentence, given as its Lines.
pub fn ask(lines: &[&str], before: Option<(&str, &str)>, tone: Tone) -> String {
    let mut p = String::new();
    if let Some((ja, vi)) = before {
        p += &format!("*[Background Information]*\n{ja} => {vi}\n\n");
    }
    p += "Please translate the following text into Vietnamese";
    if before.is_some() {
        p += ", taking the provided background information into consideration";
    }
    p += ".";
    if tone == Tone::Spoken {
        p += " Note that the translation style must strictly conform to [**natural everyday spoken Vietnamese, like subtitles of a friendly video**].";
    }
    if lines.len() > 1 {
        p += "\nYou must **retain the exact same number of delimiters in the translation. Strictly do not omit, escape, or translate these symbols, and pay close attention to their placement**.";
    }
    p += " Only output the translated result without any additional explanation.\n\n";
    if before.is_some() {
        p += "*[Source Text]*\n";
    }
    // A bar in the text itself would be counted as a delimiter.
    let lines: Vec<String> = lines.iter().map(|l| l.trim().replace([BAR, '｜'], "/")).collect();
    p + &lines.join(" | ")
}

/// The answer as one text per Line, or `None` when it does not have `n` parts.
pub fn cut(answer: &str, n: usize) -> Option<Vec<String>> {
    let parts: Vec<String> = match n {
        1 => vec![tidy(answer)],
        _ => answer.split(BAR).map(tidy).filter(|p| !p.is_empty()).collect(),
    };
    (parts.len() == n && parts.iter().all(|p| !p.is_empty())).then_some(parts)
}

/// One Line of text, without what the Model sometimes puts around it.
pub fn tidy(text: &str) -> String {
    text.replace(BAR, " ").split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Whether `vi` can be shown as the Vietnamese of `ja`. A lesson may well quote Japanese
/// words, but an answer that is mostly Japanese or far too long is not a translation.
pub fn usable(ja: &str, vi: &str) -> bool {
    let letters = vi.chars().filter(|c| c.is_alphabetic()).count();
    let japanese = vi.chars().filter(|c| matches!(c, '\u{3040}'..='\u{30ff}' | '\u{3400}'..='\u{9fff}')).count();
    !vi.is_empty() && japanese * 2 <= letters && vi.chars().count() <= 60 + ja.chars().count() * 6
}
