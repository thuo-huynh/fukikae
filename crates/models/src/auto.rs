//! Downloading every Part and Model without being asked (ADR 0010, 0015).
//!
//! [`Models::plan`] decides the next step from the files on disk, so it gives the
//! same answer after a restart. A Model the learner removed or paused is *held*
//! (a `<id>.held` marker beside its folder) and never comes back by itself.

use std::fs::{self, File};
use std::io;
use std::path::{Path, PathBuf};

use crate::{Models, Result, Status};

/// Parts first, in the order a learner meets them. Then the Models, smallest first and in the
/// order a video needs them: captions, then translation.
pub const AUTO_ORDER: &[&str] = &["words", "dictionary", "ytdlp", "pdf", "ffmpeg", "voice", "speech", "translation"];

/// Room left free beyond the download itself: archives unpack to more than their size,
/// and a system drive filled to the last byte breaks other programs.
pub const SPARE_BYTES: u64 = 700_000_000;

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

    fn is_part(&self, id: &str) -> bool {
        self.model(id).is_ok_and(|m| m.part)
    }

    /// Keeps the Model from being downloaded automatically until [`Models::release`].
    /// A Part is never held: the app cannot do without it.
    pub fn hold(&self, id: &str) -> Result<()> {
        if self.model(id)?.part {
            return Ok(());
        }
        mark(&self.dir, &self.held_marker(id))
    }

    pub fn release(&self, id: &str) -> Result<()> {
        unmark(&self.held_marker(id))
    }

    pub fn held(&self, id: &str) -> bool {
        self.held_marker(id).exists()
    }

    pub fn pause_auto(&self) -> Result<()> {
        fs::create_dir_all(&self.dir)?;
        Ok(fs::write(self.paused_marker(), PAUSED_ALL)?)
    }

    pub fn resume_auto(&self) -> Result<()> {
        unmark(&self.paused_marker())
    }

    pub fn auto_paused(&self) -> bool {
        self.paused_marker().exists()
    }

    /// Up to 0.6 the Parts came with the installer, so a pause made then was about the Models only.
    fn paused(&self, id: &str) -> bool {
        self.auto_paused() && !(self.is_part(id) && fs::read(self.paused_marker()).is_ok_and(|text| text.is_empty()))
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

    /// Bytes still to download.
    fn left(&self, id: &str) -> u64 {
        let size = self.model(id).map(|m| m.size()).unwrap_or(0);
        match self.status(id) {
            Ok(Status::Ready) => 0,
            Ok(Status::Partial { done, .. }) => size.saturating_sub(done),
            _ => size,
        }
    }

    /// What to do next, given the free bytes on the Models' drive.
    pub fn plan(&self, free: u64) -> Plan {
        let wanted = self.wanted();
        let Some(&next) = wanted.first() else { return Plan::Nothing };
        if self.paused(next) {
            return Plan::Paused;
        }
        // A drive too full for every Model may still have room for the Parts.
        let need = SPARE_BYTES + wanted.iter().filter(|id| !self.is_part(next) || self.is_part(id)).map(|id| self.left(id)).sum::<u64>();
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

/// Content of the pause marker when it covers the Parts too.
const PAUSED_ALL: &str = "all";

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
