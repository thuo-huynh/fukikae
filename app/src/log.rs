//! A plain text log in `<data>/logs/torii.log`, so a failure can be traced after the fact.
//! Each long step also leaves a marker file while it runs: when the app is killed by
//! something it cannot catch (an illegal instruction, out of memory), the marker survives
//! and the next start reports which step was running.
use std::fs::{File, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

const MAX_BYTES: u64 = 2 * 1024 * 1024;

struct Log {
    dir: PathBuf,
    file: Mutex<Option<File>>,
    /// Steps that were running when the previous run ended.
    interrupted: Vec<String>,
}

static LOG: OnceLock<Log> = OnceLock::new();

/// Opens the log (keeping one older file once it passes 2 MB), collects the markers a
/// previous run left behind and logs panics from every thread.
pub fn init(data: &Path) {
    let dir = data.join("logs");
    let _ = std::fs::create_dir_all(&dir);
    let path = dir.join("torii.log");
    // Its name up to 0.9.
    let _ = std::fs::remove_file(dir.join("fukikae.old.log"));
    if !path.exists() {
        let _ = std::fs::rename(dir.join("fukikae.log"), &path);
    }
    if std::fs::metadata(&path).map(|m| m.len() > MAX_BYTES).unwrap_or(false) {
        let _ = std::fs::rename(&path, dir.join("torii.old.log"));
    }
    let file = OpenOptions::new().create(true).append(true).open(&path).ok();
    let mut interrupted = Vec::new();
    if let Ok(rd) = std::fs::read_dir(&dir) {
        for p in rd.flatten().map(|e| e.path()) {
            if p.extension().is_some_and(|e| e == "running") {
                if let Ok(step) = std::fs::read_to_string(&p) {
                    interrupted.push(step.trim().to_string());
                }
                let _ = std::fs::remove_file(&p);
            }
        }
    }
    let _ = LOG.set(Log { dir, file: Mutex::new(file), interrupted });
    info(&format!("Torii {} started on {} {}", env!("CARGO_PKG_VERSION"), std::env::consts::OS, std::env::consts::ARCH));
    for step in interrupted_steps() {
        error(&format!("the previous run ended while this was running: {step}"));
    }
    let default = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |p| {
        let bt = std::backtrace::Backtrace::force_capture();
        error(&format!("panic: {p}\n{bt}"));
        default(p);
    }));
}

fn write(level: &str, msg: &str) {
    let Some(log) = LOG.get() else { return };
    let line = format!("{} {level} {msg}\n", chrono::Local::now().format("%Y-%m-%d %H:%M:%S%.3f"));
    if let Some(f) = log.file.lock().unwrap_or_else(|p| p.into_inner()).as_mut() {
        let _ = f.write_all(line.as_bytes());
        let _ = f.flush();
    }
}

pub fn info(msg: &str) {
    write("INFO ", msg);
}

pub fn error(msg: &str) {
    write("ERROR", msg);
}

/// The app is closing by itself: running steps were stopped, not crashed.
pub fn closed_normally() {
    if let Some(log) = LOG.get()
        && let Ok(rd) = std::fs::read_dir(&log.dir)
    {
        for p in rd.flatten().map(|e| e.path()).filter(|p| p.extension().is_some_and(|e| e == "running")) {
            let _ = std::fs::remove_file(p);
        }
    }
    info("closed");
}

pub fn dir() -> Option<PathBuf> {
    LOG.get().map(|l| l.dir.clone())
}

/// What was running when the previous run of the app ended without finishing it.
pub fn interrupted_steps() -> Vec<String> {
    LOG.get().map(|l| l.interrupted.clone()).unwrap_or_default()
}

/// Marks a step as running until the returned guard is dropped; `set` names its current phase.
pub struct Step {
    name: String,
    marker: Option<PathBuf>,
}

impl Step {
    pub fn begin(id: &str, name: &str) -> Step {
        info(&format!("start: {name}"));
        let marker = LOG.get().map(|l| l.dir.join(format!("{id}.running")));
        let step = Step { name: name.to_string(), marker };
        step.mark(name);
        step
    }

    /// Logs and records the phase now running, e.g. "tạo phụ đề: đang nghe".
    pub fn set(&self, phase: &str) {
        let label = format!("{}: {phase}", self.name);
        info(&label);
        self.mark(&label);
    }

    fn mark(&self, label: &str) {
        if let Some(m) = &self.marker {
            let _ = std::fs::write(m, format!("{label} ({})", chrono::Local::now().format("%Y-%m-%d %H:%M")));
        }
    }
}

impl Drop for Step {
    fn drop(&mut self) {
        info(&format!("end: {}", self.name));
        if let Some(m) = &self.marker {
            let _ = std::fs::remove_file(m);
        }
    }
}
