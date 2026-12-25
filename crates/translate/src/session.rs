use crate::prompt::{self, Tone};
use crate::{Error, Result};

/// Translates the sentences of one Source in order, so each knows the one before it.
/// `ask(prompt, max_tokens)` is the Model.
pub struct Session<F> {
    ask: F,
    tone: Tone,
    /// The last sentence and its Vietnamese.
    before: Option<(String, String)>,
}

impl<F: Fn(&str, usize) -> Result<String>> Session<F> {
    pub fn new(tone: Tone, ask: F) -> Self {
        Session { ask, tone, before: None }
    }

    /// The Vietnamese of each Line of one sentence. A Line can fail while the others are fine.
    pub fn sentence(&mut self, lines: &[&str]) -> Vec<Result<String>> {
        let ja = lines.concat();
        let whole = self.answer(lines, self.before.as_ref()).or_else(|e| match e {
            // The sentence before can mislead the Model; the server being gone will not get better.
            Error::Unusable(_) if self.before.is_some() => self.answer(lines, None),
            e => Err(e),
        });
        let out: Vec<Result<String>> = match whole {
            Ok(parts) => parts.into_iter().map(Ok).collect(),
            Err(Error::Unusable(_)) if lines.len() > 1 => {
                lines.iter().map(|l| self.answer(&[l], None).map(|mut p| p.remove(0))).collect()
            }
            Err(e) => {
                let text = e.to_string();
                let mut errors = vec![Err(e)];
                errors.extend(lines.iter().skip(1).map(|_| Err(Error::Server(text.clone()))));
                errors
            }
        };
        let vi: Vec<&str> = out.iter().flatten().map(String::as_str).collect();
        // An incomplete sentence would mislead the next one.
        self.before = (vi.len() == lines.len()).then(|| (ja, vi.join(" ")));
        out
    }

    fn answer(&self, lines: &[&str], before: Option<&(String, String)>) -> Result<Vec<String>> {
        let ja = lines.concat();
        let prompt = prompt::ask(lines, before.map(|(j, v)| (j.as_str(), v.as_str())), self.tone);
        let answer = (self.ask)(&prompt, 48 + ja.chars().count() * 3)?;
        // The sentence before, given again in place of this one.
        let echo = before.is_some_and(|(j, v)| *j != ja && prompt::tidy(&answer) == *v);
        prompt::cut(&answer, lines.len())
            .filter(|parts| !echo && lines.iter().zip(parts).all(|(l, p)| prompt::usable(l, p)))
            .ok_or(Error::Unusable(answer))
    }
}
