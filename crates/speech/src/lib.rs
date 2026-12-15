//! Japanese captions from speech with whisper.cpp (ADR 0007).
//!
//! Runs on the CPU, language fixed to Japanese, and hands each segment over
//! as soon as whisper.cpp finishes it so the learner can start on early
//! Lines while the rest is still running.

use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc};

use whisper_rs::{FullParams, SamplingStrategy, WhisperContext, WhisperContextParameters};

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("speech model file missing")]
    Missing,
    #[error("whisper: {0}")]
    Whisper(String),
    #[error("cancelled")]
    Cancelled,
}

pub type Result<T> = std::result::Result<T, Error>;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Segment {
    pub start_ms: u64,
    pub end_ms: u64,
    pub text: String,
}

pub struct Whisper {
    ctx: WhisperContext,
}

fn model_file(dir: &Path) -> Option<PathBuf> {
    std::fs::read_dir(dir).ok()?.flatten().map(|e| e.path()).find(|p| {
        p.extension().is_some_and(|e| e == "bin") && p.file_name().is_some_and(|n| n.to_string_lossy().starts_with("ggml-"))
    })
}

fn segment(start_cs: i64, end_cs: i64, text: &str) -> Option<Segment> {
    let text = text.trim();
    (!text.is_empty()).then(|| Segment { start_ms: (start_cs.max(0) * 10) as u64, end_ms: (end_cs.max(0) * 10) as u64, text: text.to_string() })
}

impl Whisper {
    /// Loads the `ggml-*.bin` file in the speech Model folder.
    pub fn load(dir: &Path) -> Result<Whisper> {
        let file = model_file(dir).ok_or(Error::Missing)?;
        whisper_rs::install_logging_hooks();
        let ctx = WhisperContext::new_with_params(&file, WhisperContextParameters::default())
            .map_err(|e| Error::Whisper(e.to_string()))?;
        Ok(Whisper { ctx })
    }

    /// Transcribes 16 kHz mono samples. `on_segment` is called for each
    /// segment as it finishes; the whole list is returned at the end.
    /// Setting `cancel` stops the run with [`Error::Cancelled`].
    pub fn transcribe(&self, samples: &[f32], mut on_segment: impl FnMut(&Segment), cancel: Arc<AtomicBool>) -> Result<Vec<Segment>> {
        let mut state = self.ctx.create_state().map_err(|e| Error::Whisper(e.to_string()))?;
        let (tx, rx) = mpsc::channel::<Option<Segment>>();
        let end = tx.clone();
        let mut params = FullParams::new(SamplingStrategy::Greedy { best_of: 1 });
        params.set_language(Some("ja"));
        params.set_print_progress(false);
        params.set_print_realtime(false);
        params.set_print_special(false);
        params.set_print_timestamps(false);
        let threads = std::thread::available_parallelism().map_or(4, |n| n.get()).min(8);
        params.set_n_threads(threads as i32);
        params.set_segment_callback_safe(move |d: whisper_rs::SegmentCallbackData| {
            if let Some(s) = segment(d.start_timestamp, d.end_timestamp, &d.text) {
                let _ = tx.send(Some(s));
            }
        });
        let stop = cancel.clone();
        params.set_abort_callback_safe(move || stop.load(Ordering::SeqCst));

        let mut out = Vec::new();
        let ran = std::thread::scope(|scope| {
            let run = scope.spawn(move || {
                let res = state.full(params, samples);
                // whisper-rs keeps the callback (and its sender) alive, so say "done" explicitly.
                let _ = end.send(None);
                res
            });
            while let Ok(Some(s)) = rx.recv() {
                on_segment(&s);
                out.push(s);
            }
            run.join().unwrap_or(Err(whisper_rs::WhisperError::GenericError(-1)))
        });
        if cancel.load(Ordering::SeqCst) {
            return Err(Error::Cancelled);
        }
        ran.map_err(|e| Error::Whisper(e.to_string()))?;
        Ok(out)
    }
}
