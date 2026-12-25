//! Offline Japanese → Vietnamese machine translation (ADR 0014).
//!
//! Hy-MT2, a language model made for translation, runs in llama.cpp's own server, started
//! from the Model folder and stopped when the [`Translator`] is dropped. A sentence is
//! translated whole, with the one before it as background, and its Vietnamese comes back
//! cut into the same Lines.

pub mod prompt;
mod server;
mod session;

use std::path::{Path, PathBuf};
use std::sync::Mutex;

pub use prompt::Tone;
pub use session::Session;
use server::Server;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("translation files missing: {0}")]
    Missing(&'static str),
    #[error("cannot start the translation server: {0}")]
    Start(String),
    #[error("translation server: {0}")]
    Server(String),
    #[error("no usable translation: {0}")]
    Unusable(String),
}

pub type Result<T> = std::result::Result<T, Error>;

pub struct Translator {
    dir: PathBuf,
    running: Mutex<Running>,
}

struct Running {
    server: Server,
    gpu: bool,
}

impl Translator {
    /// Starts the server in the Model folder `dir` and waits until the Model is in memory.
    ///
    /// The graphics card is several times faster, but some drivers crash or compute garbage,
    /// so it must first get one easy sentence right. Otherwise the processor does the work.
    pub fn load(dir: &Path) -> Result<Translator> {
        let on_gpu = Server::start(dir, true).and_then(|s| if speaks_vietnamese(&s) { Ok(s) } else { Err(Error::Start("wrong answers".into())) });
        let running = match on_gpu {
            Ok(server) => Running { server, gpu: true },
            Err(e @ Error::Missing(_)) => return Err(e),
            Err(_) => Running { server: Server::start(dir, false)?, gpu: false },
        };
        Ok(Translator { dir: dir.into(), running: Mutex::new(running) })
    }

    /// The sentences of one Source, translated in order.
    pub fn session(&self, tone: Tone) -> Session<impl Fn(&str, usize) -> Result<String> + '_> {
        Session::new(tone, |prompt, max_tokens| self.ask(prompt, max_tokens))
    }

    fn ask(&self, prompt: &str, max_tokens: usize) -> Result<String> {
        let mut running = self.running.lock().unwrap_or_else(|p| p.into_inner());
        match running.server.ask(prompt, max_tokens) {
            // The driver gave up in the middle of a video: go on without it.
            Err(Error::Server(_)) if running.gpu && running.server.stopped() => {
                *running = Running { server: Server::start(&self.dir, false)?, gpu: false };
                running.server.ask(prompt, max_tokens)
            }
            answer => answer,
        }
    }
}

fn speaks_vietnamese(server: &Server) -> bool {
    let thanks = prompt::ask(&["ありがとうございます。"], None, Tone::Written);
    server.ask(&thanks, 32).is_ok_and(|a| a.to_lowercase().contains("cảm ơn"))
}
