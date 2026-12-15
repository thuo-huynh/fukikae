//! Subtitle files (SRT, ASS/SSA, VTT) to Cues.

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Cue {
    pub start_ms: u64,
    pub end_ms: u64,
    pub text: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Format {
    Srt,
    Vtt,
    Ass,
}

#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum ParseError {
    #[error("no cues found")]
    Empty,
}

pub fn parse(text: &str, format: Format) -> Result<Vec<Cue>, ParseError> {
    let text = text.trim_start_matches('\u{feff}').replace("\r\n", "\n").replace('\r', "\n");
    let cues = match format {
        Format::Srt | Format::Vtt => parse_blocks(&text),
        Format::Ass => parse_ass(&text),
    };
    if cues.is_empty() { Err(ParseError::Empty) } else { Ok(cues) }
}

/// SRT and VTT: a cue starts at a timing line and runs to the next blank line
/// (whitespace-only counts as blank). Index lines and VTT headers are ignored.
fn parse_blocks(text: &str) -> Vec<Cue> {
    let mut cues = Vec::new();
    let mut current: Option<(u64, u64, Vec<String>)> = None;
    let mut flush = |c: &mut Option<(u64, u64, Vec<String>)>| {
        if let Some((start, end, body)) = c.take() {
            let text = body.join("\n");
            if !text.trim().is_empty() {
                cues.push(Cue { start_ms: start, end_ms: end, text });
            }
        }
    };
    for line in text.lines() {
        if line.trim().is_empty() {
            flush(&mut current);
        } else if line.contains("-->") {
            flush(&mut current);
            current = parse_timing(line).map(|(s, e)| (s, e, Vec::new()));
        } else if let Some((_, _, body)) = current.as_mut() {
            let clean = strip_markup(line.trim_end());
            if !clean.trim().is_empty() {
                body.push(clean);
            }
        }
    }
    flush(&mut current);
    cues
}

/// Removes HTML-like tags (`<i>`, `<font ...>`, VTT `<c.x>` and `<00:01.500>`) and
/// ASS-style override blocks (`{\an8}`) that SRT files often carry.
fn strip_markup(line: &str) -> String {
    let mut out = String::new();
    let mut in_tag = false;
    let mut in_override = false;
    for c in line.chars() {
        match c {
            '<' if !in_override => in_tag = true,
            '>' if in_tag => in_tag = false,
            '{' if !in_tag => in_override = true,
            '}' if in_override => in_override = false,
            _ if in_tag || in_override => {}
            _ => out.push(c),
        }
    }
    out
}

fn parse_timing(line: &str) -> Option<(u64, u64)> {
    let (a, b) = line.split_once("-->")?;
    let b = b.split_whitespace().next()?; // VTT may append cue settings
    Some((parse_time(a.trim())?, parse_time(b)?))
}

/// Accepts `hh:mm:ss,mmm`, `hh:mm:ss.mmm` and `mm:ss.mmm`.
fn parse_time(t: &str) -> Option<u64> {
    let t = t.replace(',', ".");
    let (hms, frac) = t.split_once('.').unwrap_or((&t, "0"));
    let parts: Vec<u64> = hms.split(':').map(|p| p.parse().ok()).collect::<Option<_>>()?;
    let secs = match parts.as_slice() {
        [h, m, s] => h * 3600 + m * 60 + s,
        [m, s] => m * 60 + s,
        _ => return None,
    };
    if !frac.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    let ms: u64 = format!("{frac:0<3}")[..3].parse().ok()?;
    Some(secs * 1000 + ms)
}

/// ASS/SSA: only `Dialogue:` events; Text is the last field and may contain commas.
fn parse_ass(text: &str) -> Vec<Cue> {
    let mut fields: Vec<String> = Vec::new();
    let mut cues = Vec::new();
    for line in text.lines() {
        if let Some(f) = line.strip_prefix("Format:") {
            fields = f.split(',').map(|x| x.trim().to_ascii_lowercase()).collect();
            continue;
        }
        let Some(rest) = line.strip_prefix("Dialogue:") else { continue };
        if fields.is_empty() { continue; }
        let values: Vec<&str> = rest.splitn(fields.len(), ',').map(str::trim).collect();
        let get = |name: &str| fields.iter().position(|f| f == name).and_then(|i| values.get(i).copied());
        let (Some(start), Some(end), Some(raw)) = (get("start"), get("end"), get("text")) else { continue };
        let (Some(start), Some(end)) = (parse_time(start), parse_time(end)) else { continue };
        let body = strip_ass_tags(raw);
        if body.trim().is_empty() { continue; }
        cues.push(Cue { start_ms: start, end_ms: end, text: body });
    }
    cues
}

fn strip_ass_tags(raw: &str) -> String {
    let mut out = String::new();
    let mut depth = 0;
    for c in raw.chars() {
        match c {
            '{' => depth += 1,
            '}' if depth > 0 => depth -= 1,
            _ if depth == 0 => out.push(c),
            _ => {}
        }
    }
    out.replace("\\N", "\n").replace("\\n", "\n").replace("\\h", " ")
}
