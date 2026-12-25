//! Downloading every Model without being asked (ADR 0010).
//!
//! [`Models::plan`] decides the next step from the files on disk, so it gives the
//! same answer after a restart. A Model the learner removed or paused is *held*
//! (a `<id>.held` marker beside its folder) and never comes back by itself.

use std::fs::{self, File};
use std::io;
use std::path::{Path, PathBuf};

use crate::{Models, Result, Status};

/// Smallest first, then in the order a video needs them: captions, then translation.
pub const AUTO_ORDER: &[&str] = &["voice", "speech", "translation"];

/// Room left free beyond the download itself: archives unpack to more than their size,
/// and a system drive filled to the last byte breaks other programs.
pub const SPARE_BYTES: u64 = 400_000_000;

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Plan {
    /// Every Model is ready or held.
    Nothing,
    /// The learner paused all automatic downloads.
    Paused,
    /// Not enough room for what is left; `short_by` more bytes must be freed.
    NoSpace { short_by: u64 },
    Download(String),
}

impl Models {
    fn held_marker(&self, id: &str) -> PathBuf {
        self.dir.join(format!("{id}.held"))
    }

    fn paused_marker(&self) -> PathBuf {
        self.dir.join("auto.paused")
    }

    /// Keeps the Model from being downloaded automatically until [`Models::release`].
    pub fn hold(&self, id: &str) -> Result<()> {
        self.model(id)?;
        mark(&self.dir, &self.held_marker(id))
    }

    pub fn release(&self, id: &str) -> Result<()> {
        unmark(&self.held_marker(id))
    }

    pub fn held(&self, id: &str) -> bool {
        self.held_marker(id).exists()
    }

    pub fn pause_auto(&self) -> Result<()> {
        mark(&self.dir, &self.paused_marker())
    }

    pub fn resume_auto(&self) -> Result<()> {
        unmark(&self.paused_marker())
    }

    pub fn auto_paused(&self) -> bool {
        self.paused_marker().exists()
    }

    /// Ids still to download automatically, in order.
    pub fn wanted(&self) -> Vec<&str> {
        AUTO_ORDER
            .iter()
            .copied()
            .filter(|id| !self.held(id) && matches!(self.status(id), Ok(Status::Missing | Status::Partial { .. })))
            .collect()
    }

    /// `(done, total)` bytes over every Model that is not held, finished ones included,
    /// so the total stays the same while Models complete.
    pub fn auto_bytes(&self) -> (u64, u64) {
        AUTO_ORDER.iter().filter(|id| !self.held(id)).fold((0, 0), |(d, t), id| {
            let size = self.model(id).map(|m| m.size()).unwrap_or(0);
            match self.status(id) {
                Ok(Status::Ready) => (d + size, t + size),
                Ok(Status::Partial { done, .. }) => (d + done, t + size),
                _ => (d, t + size),
            }
        })
    }

    /// What to do next, given the free bytes on the Models' drive.
    pub fn plan(&self, free: u64) -> Plan {
        let wanted = self.wanted();
        let Some(next) = wanted.first() else { return Plan::Nothing };
        if self.auto_paused() {
            return Plan::Paused;
        }
        let (done, total) = self.auto_bytes();
        let need = total - done + SPARE_BYTES;
        if free < need {
            return Plan::NoSpace { short_by: need - free };
        }
        Plan::Download(next.to_string())
    }

    /// Free bytes on the drive holding the Models. `u64::MAX` when the system does not say,
    /// so a full disk shows up as a write error instead of blocking the download.
    pub fn free_space(&self) -> u64 {
        let _ = fs::create_dir_all(&self.dir);
        fs4::available_space(&self.dir).unwrap_or(u64::MAX)
    }
}

fn mark(dir: &Path, marker: &Path) -> Result<()> {
    fs::create_dir_all(dir)?;
    File::create(marker)?;
    Ok(())
}

fn unmark(marker: &Path) -> Result<()> {
    match fs::remove_file(marker) {
        Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e.into()),
        _ => Ok(()),
    }
}
