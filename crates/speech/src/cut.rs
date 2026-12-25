//! Cuts a recording into the stretches that hold speech, each short enough for the Model.
//!
//! The Model leaves sentences out when a stretch is long or has music and silence between
//! the voices, so it only gets to hear where someone speaks.

use std::ops::Range;
use std::path::Path;
use std::sync::Mutex;

use ort::environment::Environment;
use ort::session::Session;
use ort::value::Tensor;

use crate::{model, Error, Result};

/// Samples per step of the voice detector (32 ms).
const STEP: usize = 512;
/// Samples of the step before that the detector wants to see again.
const BEFORE: usize = 64;
const STEP_MS: usize = 32;

/// Speech starts above the first likelihood and ends below the second.
const START: f32 = 0.5;
const STOP: f32 = 0.35;
/// A silence shorter than this is part of the speech around it.
const SILENCE: usize = 300 / STEP_MS;
/// Kept on both sides. With 200 ms the Model lost twice as many words as with 400.
const MARGIN: usize = 400 / STEP_MS;
/// Voices closer together than this, margins aside, share a stretch.
const NEAR: usize = 700 / STEP_MS;
const LONGEST: usize = 15_000 / STEP_MS;

/// Silero VAD: how likely each step of a recording is speech.
pub struct Voices {
    session: Mutex<Session>,
}

pub struct Speech {
    /// What to write down, in samples, in order.
    pub stretches: Vec<Range<usize>>,
    /// Where the voices are, in milliseconds.
    pub voices: Vec<Range<u64>>,
}

impl Voices {
    pub fn load(file: &Path, env: &Environment) -> Result<Voices> {
        let session = Session::builder(env).map_err(model)?.with_intra_threads(1).map_err(model)?.commit_from_file(file).map_err(model)?;
        Ok(Voices { session: Mutex::new(session) })
    }

    /// Where someone speaks in `samples`. `stop` is asked now and then.
    pub fn find(&self, samples: &[f32], stop: &dyn Fn() -> bool) -> Result<Speech> {
        let speech = self.likelihoods(samples, stop)?;
        Ok(Speech {
            stretches: stretches(&speech).into_iter().map(|r| r.start * STEP..(r.end * STEP).min(samples.len())).collect(),
            voices: voices(&speech).into_iter().map(|r| (r.start * STEP_MS) as u64..(r.end * STEP_MS) as u64).collect(),
        })
    }

    fn likelihoods(&self, samples: &[f32], stop: &dyn Fn() -> bool) -> Result<Vec<f32>> {
        let mut session = self.session.lock().unwrap_or_else(|p| p.into_inner());
        let mut state = vec![0f32; 2 * 128];
        let mut heard = vec![0f32; BEFORE + STEP];
        let mut out = Vec::with_capacity(samples.len() / STEP + 1);
        for (i, step) in samples.chunks(STEP).enumerate() {
            if i % 1024 == 0 && stop() {
                return Err(Error::Cancelled);
            }
            heard.copy_within(STEP.., 0);
            heard[BEFORE..].fill(0.0);
            heard[BEFORE..BEFORE + step.len()].copy_from_slice(step);
            let res = session
                .run(ort::inputs![
                    "input" => Tensor::from_array(([1usize, BEFORE + STEP], heard.clone())).map_err(model)?,
                    "state" => Tensor::from_array(([2usize, 1, 128], state)).map_err(model)?,
                    "sr" => Tensor::from_array(([0usize; 0], vec![16_000i64])).map_err(model)?,
                ])
                .map_err(model)?;
            out.push(res["output"].try_extract_tensor::<f32>().map_err(model)?.1[0]);
            state = res["stateN"].try_extract_tensor::<f32>().map_err(model)?.1.to_vec();
        }
        Ok(out)
    }
}

/// Ranges of steps, from the likelihood of speech in each.
fn stretches(speech: &[f32]) -> Vec<Range<usize>> {
    let mut out: Vec<Range<usize>> = Vec::new();
    for voice in voices(speech) {
        let voice = voice.start.saturating_sub(MARGIN)..(voice.end + MARGIN).min(speech.len());
        match out.last_mut() {
            Some(last) if voice.start < last.end + NEAR && voice.end - last.start <= LONGEST => last.end = voice.end,
            Some(last) if voice.start < last.end => {
                let middle = (voice.start + last.end) / 2;
                last.end = middle;
                shorten(middle..voice.end, speech, &mut out);
            }
            _ => shorten(voice, speech, &mut out),
        }
    }
    out
}

/// Where someone speaks, short silences included.
fn voices(speech: &[f32]) -> Vec<Range<usize>> {
    let mut out = Vec::new();
    let mut open: Option<Range<usize>> = None;
    for (i, &p) in speech.iter().enumerate() {
        match &mut open {
            None if p >= START => open = Some(i..i + 1),
            Some(voice) if p >= STOP => voice.end = i + 1,
            Some(voice) if i - voice.end >= SILENCE => out.extend(open.take()),
            _ => {}
        }
    }
    out.extend(open);
    out
}

/// Stretches of speech, in milliseconds, that none of the `texts` (start, end) covers, each
/// with the number of texts before it. The Model sometimes passes over a whole sentence.
pub fn unheard(voices: &[Range<u64>], within: Range<u64>, texts: &[(u64, u64)]) -> Vec<(usize, Range<u64>)> {
    const LEAST_MS: u64 = 1_000;
    let margin = (MARGIN * STEP_MS) as u64;
    let mut out = Vec::new();
    let mut from = within.start;
    for i in 0..=texts.len() {
        let gap = from..texts.get(i).map_or(within.end, |t| t.0);
        let missed: Vec<_> = voices
            .iter()
            .map(|v| v.start.max(gap.start)..v.end.min(gap.end))
            .filter(|v| v.end >= v.start + LEAST_MS)
            .collect();
        if let (Some(first), Some(last)) = (missed.first(), missed.last()) {
            out.push((i, first.start.saturating_sub(margin).max(gap.start)..(last.end + margin).min(gap.end)));
        }
        from = texts.get(i).map_or(from, |t| t.1.max(from));
    }
    out
}

/// Someone who speaks on without a pause is cut where it sounds least like speech.
fn shorten(voice: Range<usize>, speech: &[f32], out: &mut Vec<Range<usize>>) {
    let mut from = voice.start;
    while voice.end - from > LONGEST {
        let search = from + LONGEST / 2..from + LONGEST;
        let cut = search.min_by(|&a, &b| speech[a].total_cmp(&speech[b])).unwrap_or(from + LONGEST);
        out.push(from..cut);
        from = cut;
    }
    out.push(from..voice.end);
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Likelihoods from `(steps, value)` runs.
    fn heard(runs: &[(usize, f32)]) -> Vec<f32> {
        runs.iter().flat_map(|&(n, p)| std::iter::repeat_n(p, n)).collect()
    }

    #[test]
    fn silence_and_music_are_left_out_and_speech_keeps_a_margin() {
        let speech = heard(&[(200, 0.1), (100, 0.9), (300, 0.0)]);
        assert_eq!(stretches(&speech), vec![200 - MARGIN..300 + MARGIN]);
        assert!(stretches(&heard(&[(500, 0.3)])).is_empty());
        assert!(stretches(&[]).is_empty());
    }

    #[test]
    fn a_breath_does_not_end_the_speech_but_a_scene_change_does() {
        let speech = heard(&[(50, 0.9), (20, 0.0), (50, 0.9), (NEAR + 2 * MARGIN + 5, 0.0), (50, 0.9)]);
        let got = stretches(&speech);
        assert_eq!(got.len(), 2);
        assert_eq!(got[0], 0..120 + MARGIN);
        assert_eq!(got[1].end, speech.len());
    }

    #[test]
    fn stretches_stay_short_enough_and_never_overlap() {
        // Voices of 5 seconds with half a second between them: they cannot all share one stretch.
        let speech = heard(&[(156, 0.9), (16, 0.0)].repeat(8));
        let got = stretches(&speech);
        assert!(got.iter().all(|r| r.len() <= LONGEST), "{got:?}");
        assert!(got.windows(2).all(|w| w[0].end <= w[1].start), "{got:?}");
        assert_eq!(got.len(), 4);
    }

    #[test]
    fn speech_that_left_no_text_is_found_again() {
        // Speech at 0-3 s and 4-8 s, but text only for 0-2.8 s and 7-8 s.
        let voices = [0..3_000, 4_000..8_000];
        assert_eq!(unheard(&voices, 0..8_400, &[(0, 1_000), (1_000, 2_800), (7_000, 8_000)]), [(2, 3_616..7_000)]);
        assert!(unheard(&voices, 0..8_400, &[(0, 2_800), (4_300, 8_000)]).is_empty());
        assert_eq!(unheard(&voices, 0..8_400, &[]), [(0, 0..8_400)]);
    }

    #[test]
    fn someone_who_never_pauses_is_cut_at_the_least_speech_like_moment() {
        let mut speech = vec![0.9; LONGEST + 200];
        speech[LONGEST - 100] = 0.4;
        assert_eq!(stretches(&speech), [0..LONGEST - 100, LONGEST - 100..LONGEST + 200]);
    }
}
