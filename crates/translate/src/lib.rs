//! Offline Japanese → Vietnamese machine translation (ADR 0007).
//!
//! NLLB-200 distilled 600M, int8 ONNX export (encoder plus a decoder without
//! past key values), run through onnxruntime loaded at run time. Greedy
//! decoding, one Line at a time.

use std::path::Path;
use std::sync::Mutex;

use ort::environment::Environment;
use ort::session::Session;
use ort::value::Tensor;
use tokenizers::Tokenizer;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("translation files missing: {0}")]
    Missing(&'static str),
    #[error("cannot load onnxruntime: {0}")]
    Runtime(String),
    #[error("translation model: {0}")]
    Model(String),
}

pub type Result<T> = std::result::Result<T, Error>;

const SOURCE_LANG: &str = "jpn_Jpan";
const TARGET_LANG: &str = "vie_Latn";
const MAX_TOKENS: usize = 1024;

pub struct Translator {
    encoder: Mutex<Session>,
    decoder: Mutex<Session>,
    tokenizer: Tokenizer,
    source: u32,
    target: u32,
    eos: u32,
    _env: Environment,
}

fn model<E: std::fmt::Display>(e: E) -> Error {
    Error::Model(e.to_string())
}

impl Translator {
    /// `dir` is the translation Model folder; `onnxruntime` the library shipped with the app.
    pub fn load(dir: &Path, onnxruntime: &Path) -> Result<Translator> {
        let file = |name: &'static str| {
            let p = dir.join(name);
            if p.exists() { Ok(p) } else { Err(Error::Missing(name)) }
        };
        let (enc, dec, tok) = (file("encoder_model_quantized.onnx")?, file("decoder_model_quantized.onnx")?, file("tokenizer.json")?);
        if !onnxruntime.exists() {
            return Err(Error::Missing("onnxruntime"));
        }
        let env = ort::init_from(onnxruntime)
            .map_err(|e| Error::Runtime(e.to_string()))?
            .with_name("fukikae")
            .build()
            .map_err(|e| Error::Runtime(e.to_string()))?;
        let session = |p: &Path| -> Result<Session> {
            let threads = std::thread::available_parallelism().map_or(4, |n| n.get()).min(8);
            Session::builder(&env)
                .map_err(model)?
                .with_intra_threads(threads)
                .map_err(model)?
                .commit_from_file(p)
                .map_err(model)
        };
        let (encoder, decoder) = (session(&enc)?, session(&dec)?);
        let tokenizer = Tokenizer::from_file(&tok).map_err(model)?;
        let id = |t: &str| tokenizer.token_to_id(t).ok_or_else(|| Error::Model(format!("token {t} not in tokenizer")));
        let (source, target, eos) = (id(SOURCE_LANG)?, id(TARGET_LANG)?, id("</s>")?);
        Ok(Translator { encoder: Mutex::new(encoder), decoder: Mutex::new(decoder), tokenizer, source, target, eos, _env: env })
    }

    /// One Japanese Line to Vietnamese.
    pub fn translate(&self, ja: &str) -> Result<String> {
        let ja = ja.trim();
        if ja.is_empty() {
            return Ok(String::new());
        }
        // NLLB input: source language token, the text, end of sentence.
        let enc = self.tokenizer.encode(ja, false).map_err(model)?;
        let mut ids: Vec<i64> = vec![self.source as i64];
        // NLLB has 1024 positions; a longer paragraph is cut rather than refused.
        ids.extend(enc.get_ids().iter().take(MAX_TOKENS - 2).map(|&i| i as i64));
        ids.push(self.eos as i64);
        let n = ids.len();
        let mask = vec![1i64; n];

        let (hidden_shape, hidden) = {
            let mut encoder = self.encoder.lock().unwrap_or_else(|p| p.into_inner());
            let out = encoder
                .run(ort::inputs![
                    "input_ids" => Tensor::from_array(([1usize, n], ids)).map_err(model)?,
                    "attention_mask" => Tensor::from_array(([1usize, n], mask.clone())).map_err(model)?,
                ])
                .map_err(model)?;
            let (shape, data) = out["last_hidden_state"].try_extract_tensor::<f32>().map_err(model)?;
            (shape.iter().map(|&d| d as usize).collect::<Vec<_>>(), data.to_vec())
        };

        // Decoder starts from </s>, then the forced target-language token.
        let mut out: Vec<i64> = vec![self.eos as i64, self.target as i64];
        let max = (2 * n + 16).min(256);
        let mut decoder = self.decoder.lock().unwrap_or_else(|p| p.into_inner());
        while out.len() < max {
            let m = out.len();
            let outputs = decoder
                .run(ort::inputs![
                    "input_ids" => Tensor::from_array(([1usize, m], out.clone())).map_err(model)?,
                    "encoder_attention_mask" => Tensor::from_array(([1usize, n], mask.clone())).map_err(model)?,
                    "encoder_hidden_states" => Tensor::from_array((hidden_shape.clone(), hidden.clone())).map_err(model)?,
                ])
                .map_err(model)?;
            let (shape, logits) = outputs["logits"].try_extract_tensor::<f32>().map_err(model)?;
            let vocab = shape[2] as usize;
            let last = &logits[(m - 1) * vocab..m * vocab];
            let next = last.iter().enumerate().fold((0, f32::MIN), |best, (i, &v)| if v > best.1 { (i, v) } else { best }).0 as i64;
            if next == self.eos as i64 {
                break;
            }
            out.push(next);
        }
        let ids: Vec<u32> = out[2..].iter().map(|&i| i as u32).collect();
        let text = self.tokenizer.decode(&ids, true).map_err(model)?;
        Ok(text.trim().to_string())
    }
}
