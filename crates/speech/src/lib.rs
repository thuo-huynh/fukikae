//! Japanese captions from speech with Cohere Transcribe 2, 2B or Nano (ADR 0016).
//!
//! Runs on the CPU through onnxruntime, language fixed to Japanese. A recording is cut
//! into the stretches where someone speaks; each is written down, then every token gets its
//! time from the Model's own timestamp head, and the tokens become Lines that are handed
//! over as they finish, so the learner can start before the rest is done.

mod align;
mod cut;
mod mel;
mod runtime;

pub use runtime::in_use;

use std::borrow::Cow;
use std::ops::Range;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;

use fukikae_core::lines::{LineBuilder, Piece};
use fukikae_core::subtitle::Cue;
use ort::session::{Session, SessionInputValue};
use ort::value::{DynValue, Tensor};
use tokenizers::Tokenizer;
use unicode_normalization::UnicodeNormalization;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("speech model file missing: {0}")]
    Missing(String),
    #[error("cannot load onnxruntime: {0}")]
    Runtime(String),
    #[error("speech model: {0}")]
    Model(String),
    #[error("cancelled")]
    Cancelled,
}

pub type Result<T> = std::result::Result<T, Error>;

/// What [`Recognizer::transcribe`] tells while it listens.
#[derive(Debug)]
pub enum Heard<'a> {
    Line(&'a Cue),
    /// Everything before this many milliseconds has been listened to.
    Upto(u64),
}

/// Self-attention heads and their size in the decoder's cache.
const CACHE: [usize; 2] = [4, 128];
/// One frame of the timestamp head.
const FRAME_MS: u64 = 80;
const PROMPT: [&str; 6] = ["▁", "<|startofcontext|>", "<|startoftranscript|>", "<|pnc|>", "<|verbatim|>", "<|ja|>"];
const END: &str = "<|endoftext|>";
/// The fastest speech stays far below this; more means the Model is repeating itself.
const TOKENS_PER_SECOND: usize = 14;

fn model<E: std::fmt::Display>(e: E) -> Error {
    Error::Model(e.to_string())
}

pub struct Recognizer {
    voices: cut::Voices,
    encoder: Mutex<Session>,
    decoder: Mutex<Session>,
    /// Decoder layers: 4 in Nano, 8 in the 2B.
    layers: usize,
    text: Tokenizer,
    /// The timestamp head's own vocabulary.
    sounds: Tokenizer,
    mel: mel::Mel,
    prompt: Vec<i64>,
    end: i64,
    blank: u32,
}

/// The onnxruntime library in the Model folder: it is unpacked from Microsoft's own Python
/// package, the smallest official download of it.
fn library(dir: &Path) -> Option<PathBuf> {
    let folder = dir.join("onnxruntime").join("capi");
    std::fs::read_dir(folder).ok()?.flatten().map(|e| e.path()).find(|p| {
        p.file_name().is_some_and(|n| {
            let n = n.to_string_lossy();
            n == "onnxruntime.dll" || n.starts_with("libonnxruntime.so")
        })
    })
}

impl Recognizer {
    /// Loads everything in the speech Model folder.
    pub fn load(dir: &Path) -> Result<Recognizer> {
        let file = |name: &str| {
            let p = dir.join(name);
            if p.exists() { Ok(p) } else { Err(Error::Missing(name.to_string())) }
        };
        // The 2B comes at 4 bits, Nano at 8.
        let (encoder, decoder) = match (file("encoder_q4.onnx"), file("decoder_q4.onnx")) {
            (Ok(encoder), Ok(decoder)) => (encoder, decoder),
            _ => (file("encoder_int8h.onnx")?, file("decoder_int8.onnx")?),
        };
        let (text, sounds) = (file("tokenizer.json")?, file("alignment-tokenizer.json")?);
        let voices = file("silero_vad.onnx")?;
        let env = runtime::environment(&library(dir).ok_or_else(|| Error::Missing("onnxruntime".into()))?)?;
        let session = |p: &Path| -> Result<Session> {
            let threads = std::thread::available_parallelism().map_or(4, |n| n.get()).min(8);
            Session::builder(&env).map_err(model)?.with_intra_threads(threads).map_err(model)?.commit_from_file(p).map_err(model)
        };
        let text = Tokenizer::from_file(text).map_err(model)?;
        let sounds = Tokenizer::from_file(sounds).map_err(model)?;
        let id = |t: &Tokenizer, token: &str| t.token_to_id(token).ok_or_else(|| Error::Model(format!("token {token} not in tokenizer")));
        let decoder = session(&decoder)?;
        Ok(Recognizer {
            layers: decoder.inputs().iter().filter(|i| i.name().starts_with("past_k_")).count(),
            voices: cut::Voices::load(&voices, &env)?,
            encoder: Mutex::new(session(&encoder)?),
            decoder: Mutex::new(decoder),
            prompt: PROMPT.iter().map(|t| id(&text, t).map(i64::from)).collect::<Result<_>>()?,
            end: id(&text, END)?.into(),
            blank: id(&sounds, "▁")?,
            text,
            sounds,
            mel: mel::Mel::new(),
        })
    }

    /// Writes down 16 kHz mono samples. `phrases` gives the byte positions where a phrase
    /// starts in a text, so that a long sentence is broken there. `on` hears of each Line as
    /// it finishes; the whole list is returned at the end. Setting `cancel` stops the run
    /// with [`Error::Cancelled`].
    pub fn transcribe(&self, samples: &[f32], phrases: &dyn Fn(&str) -> Vec<usize>, mut on: impl FnMut(Heard), cancel: &AtomicBool) -> Result<Vec<Cue>> {
        let mut out = Vec::new();
        let mut lines = LineBuilder::default();
        let speech = self.voices.find(samples, &|| cancel.load(Ordering::SeqCst))?;
        for stretch in speech.stretches {
            let upto = stretch.end as u64 / 16;
            for piece in self.all_pieces(samples, stretch, &speech.voices, cancel)? {
                for line in lines.push(piece, phrases) {
                    on(Heard::Line(&line));
                    out.push(line);
                }
            }
            on(Heard::Upto(upto));
        }
        for line in lines.finish(phrases) {
            on(Heard::Line(&line));
            out.push(line);
        }
        on(Heard::Upto(samples.len() as u64 / 16));
        Ok(out)
    }

    /// The pieces of one stretch, timed from the start of the recording. Where the Model
    /// passed over someone speaking, it listens once more to just that.
    fn all_pieces(&self, samples: &[f32], stretch: Range<usize>, voices: &[Range<u64>], cancel: &AtomicBool) -> Result<Vec<Piece>> {
        let at = |range: Range<usize>| -> Result<Vec<Piece>> {
            let (offset, end) = (range.start as u64 / 16, range.end as u64 / 16);
            let mut pieces = self.pieces(&samples[range], cancel)?;
            for p in &mut pieces {
                p.start_ms += offset;
                p.end_ms = (p.end_ms + offset).min(end);
            }
            Ok(pieces)
        };
        let mut pieces = at(stretch.clone())?;
        let texts: Vec<_> = pieces.iter().map(|p| (p.start_ms, p.end_ms)).collect();
        let within = stretch.start as u64 / 16..stretch.end as u64 / 16;
        // From the last to the first, so that the positions stay right.
        for (i, missed) in cut::unheard(voices, within.clone(), &texts).into_iter().rev() {
            // The same sound again would only give the same answer.
            if missed != within {
                let found = at(missed.start as usize * 16..missed.end as usize * 16)?;
                pieces.splice(i..i, found);
            }
        }
        Ok(pieces)
    }

    /// The text of up to 35 seconds in pieces of a few characters, each with its time.
    fn pieces(&self, samples: &[f32], cancel: &AtomicBool) -> Result<Vec<Piece>> {
        let (frames, features) = self.mel.features(samples);
        // Less than a tenth of a second holds no word.
        if frames < 10 {
            return Ok(Vec::new());
        }
        let mut encoder = self.encoder.lock().unwrap_or_else(|p| p.into_inner());
        let input = Tensor::from_array(([1usize, frames, mel::BANDS], features)).map_err(model)?;
        let mut encoded = encoder.run(ort::inputs!["input_features" => input]).map_err(model)?;
        let cross = cache_names("cross", self.layers).map(|n| take(&mut encoded, &n).map(|v| (n, v))).collect::<Result<Vec<_>>>()?;

        let tokens = self.decode(&cross, samples.len() / 16_000 * TOKENS_PER_SECOND + 40, cancel)?;
        let words = self.words(&tokens)?;
        let (shape, scores) = encoded["timestamp_logprobs"].try_extract_tensor::<f32>().map_err(model)?;
        self.time(words, scores, shape[2] as usize, samples.len() as u64 / 16)
    }

    /// Greedy decoding, one token at a time, keeping what the decoder already worked out.
    fn decode(&self, cross: &[(String, DynValue)], most: usize, cancel: &AtomicBool) -> Result<Vec<u32>> {
        let mut decoder = self.decoder.lock().unwrap_or_else(|p| p.into_inner());
        let [heads, size] = CACHE;
        let mut past = cache_names("past", self.layers)
            .map(|n| Ok((n, Tensor::from_array(([1, heads, 0, size], Vec::<f32>::new())).map_err(model)?.into_dyn())))
            .collect::<Result<Vec<_>>>()?;
        let mut feed = self.prompt.clone();
        let mut tokens = Vec::new();
        while tokens.len() < most {
            if cancel.load(Ordering::SeqCst) {
                return Err(Error::Cancelled);
            }
            let ids = Tensor::from_array(([1usize, feed.len()], feed)).map_err(model)?;
            let mut inputs: Vec<(Cow<str>, SessionInputValue)> = vec![("input_ids".into(), ids.into())];
            inputs.extend(past.iter().chain(cross).map(|(n, v)| (n.as_str().into(), v.into())));
            let mut output = decoder.run(inputs).map_err(model)?;
            let next = {
                let (_, logits) = output["logits"].try_extract_tensor::<f32>().map_err(model)?;
                logits.iter().enumerate().fold((0, f32::MIN), |best, (i, &v)| if v > best.1 { (i, v) } else { best }).0
            };
            if next as i64 == self.end {
                break;
            }
            tokens.push(next as u32);
            feed = vec![next as i64];
            past = cache_names("past", self.layers).zip(cache_names("present", self.layers)).map(|(n, new)| Ok((n, take(&mut output, &new)?))).collect::<Result<_>>()?;
        }
        Ok(tokens)
    }

    /// The tokens as text. One character can be spread over several tokens.
    fn words(&self, tokens: &[u32]) -> Result<Vec<String>> {
        let mut out = Vec::new();
        let mut waiting = Vec::new();
        for &t in tokens {
            waiting.push(t);
            let text = self.text.decode(&waiting, true).map_err(model)?;
            if !text.contains('\u{FFFD}') {
                waiting.clear();
                if !text.is_empty() {
                    out.push(text);
                }
            }
        }
        Ok(out)
    }

    fn time(&self, words: Vec<String>, scores: &[f32], classes: usize, length_ms: u64) -> Result<Vec<Piece>> {
        // What the timestamp head knows of each word; nothing for punctuation.
        let mut labels = Vec::new();
        let mut owned = Vec::new();
        for w in &words {
            let plain = w.nfkc().collect::<String>().to_lowercase();
            let ids = self.sounds.encode(plain, false).map_err(model)?;
            let from = labels.len();
            labels.extend(ids.get_ids().iter().filter(|&&i| i != self.blank).map(|&i| i as usize));
            owned.push(from..labels.len());
        }
        let Some(spans) = align::align(scores, classes, self.blank as usize, &labels) else {
            // Too much text for the sound: spread it evenly.
            let n = words.len().max(1) as u64;
            return Ok(words
                .into_iter()
                .zip(0..)
                .map(|(text, i)| Piece { text, start_ms: length_ms * i / n, end_ms: length_ms * (i + 1) / n })
                .collect());
        };
        let mut last = 0;
        let mut pieces: Vec<Piece> = words
            .into_iter()
            .zip(owned)
            .map(|(text, own)| {
                let (start, end) = match spans.get(own) {
                    Some([]) | None => (last, last),
                    Some(s) => (s[0].0 as u64 * FRAME_MS, s[s.len() - 1].1 as u64 * FRAME_MS),
                };
                last = end;
                Piece { text, start_ms: start, end_ms: end }
            })
            .collect();
        round_out(&mut pieces, length_ms);
        Ok(pieces)
    }
}

/// The timestamp head marks the heart of a sound. Each piece gets back a little of what is
/// around it, so that playing one Line cuts off neither its first nor its last sound.
fn round_out(pieces: &mut [Piece], length_ms: u64) {
    const LEAD_MS: u64 = 80;
    const TAIL_MS: u64 = 240;
    let mut before = 0;
    for i in 0..pieces.len() {
        let next = pieces.get(i + 1).map_or(length_ms, |n| n.start_ms);
        let p = &mut pieces[i];
        p.start_ms = p.start_ms.saturating_sub(LEAD_MS).max(before);
        p.end_ms = (p.end_ms + TAIL_MS).min(next).max(p.start_ms);
        before = p.end_ms;
    }
}

fn cache_names(kind: &'static str, layers: usize) -> impl Iterator<Item = String> {
    (0..layers).flat_map(move |i| ["k", "v"].map(|t| format!("{kind}_{t}_{i}")))
}

fn take(outputs: &mut ort::session::SessionOutputs, name: &str) -> Result<DynValue> {
    outputs.remove(name).ok_or_else(|| Error::Model(format!("no output {name}")))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pieces_keep_their_first_and_last_sound_without_running_into_each_other() {
        let piece = |start_ms, end_ms| Piece { text: "あ".into(), start_ms, end_ms };
        let mut pieces = [piece(400, 480), piece(560, 640), piece(2_000, 2_080)];
        round_out(&mut pieces, 2_200);
        assert_eq!(pieces.map(|p| (p.start_ms, p.end_ms)), [(320, 560), (560, 880), (1_920, 2_200)]);
    }
}
