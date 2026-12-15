//! Documents (PDF pages, pasted text) as Lines.

const TERMINATORS: &[char] = &['。', '！', '？', '!', '?', '．'];
const CLOSERS: &[char] = &['」', '』', '）', ')', '】', '”', '’'];

/// Splits document text into Lines: a blank line ends a paragraph, wrapped lines
/// inside a paragraph join, and a sentence ends after 。！？ (with any closing quote).
pub fn split_lines(text: &str) -> Vec<String> {
    let mut lines = Vec::new();
    for para in paragraphs(text) {
        let mut cur = String::new();
        let mut chars = para.chars().peekable();
        while let Some(c) = chars.next() {
            cur.push(c);
            if TERMINATORS.contains(&c) {
                while let Some(&n) = chars.peek() {
                    if TERMINATORS.contains(&n) || CLOSERS.contains(&n) {
                        cur.push(n);
                        chars.next();
                    } else {
                        break;
                    }
                }
                push(&mut lines, &mut cur);
            }
        }
        push(&mut lines, &mut cur);
    }
    lines
}

fn push(lines: &mut Vec<String>, cur: &mut String) {
    let t = cur.trim();
    if !t.is_empty() {
        lines.push(t.to_string());
    }
    cur.clear();
}

/// Paragraphs with their wrapped lines joined. Latin text across a wrap keeps a space.
fn paragraphs(text: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    for raw in text.lines() {
        let line = raw.trim();
        if line.is_empty() {
            if !cur.is_empty() {
                out.push(std::mem::take(&mut cur));
            }
            continue;
        }
        let latin_join = cur.chars().last().is_some_and(|c| c.is_ascii_alphanumeric())
            && line.chars().next().is_some_and(|c| c.is_ascii_alphanumeric());
        if latin_join {
            cur.push(' ');
        }
        cur.push_str(line);
    }
    if !cur.is_empty() {
        out.push(cur);
    }
    out
}

/// True when consecutive glyph positions (x, y in page units) mostly step down a
/// column rather than along a row, as in vertical (tategaki) Japanese.
pub fn is_vertical(points: &[(f32, f32)]) -> bool {
    let (mut vertical, mut horizontal) = (0usize, 0usize);
    for w in points.windows(2) {
        let (dx, dy) = ((w[1].0 - w[0].0).abs(), (w[1].1 - w[0].1).abs());
        if dx == 0.0 && dy == 0.0 {
            continue;
        }
        if dy > dx {
            vertical += 1;
        } else {
            horizontal += 1;
        }
    }
    vertical > horizontal
}
