//! Files the app downloads: offline Models (ADR 0007) and the Parts it needs itself (ADR 0015).
//!
//! Every file has a pinned URL, size and sha256 in the registry. A file is
//! downloaded to `<name>.part`, resumed with an HTTP Range request, checked,
//! then renamed (or unpacked, leaving a `<name>.ok` marker). A Model is ready
//! when all of its files for this system are in place.

mod auto;
pub use auto::{Plan, AUTO_ORDER, SPARE_BYTES};

use std::fs::{self, File, OpenOptions};
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use serde::Deserialize;
use sha2::{Digest, Sha256};

#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("unknown model {0}")]
    Unknown(String),
    #[error("paused")]
    Paused,
    #[error("network: {0}")]
    Network(String),
    #[error("{0} does not match its pinned sha256")]
    Corrupt(String),
    #[error("{0} has no pinned sha256 yet")]
    NotPinned(String),
    #[error("disk: {0}")]
    Io(#[from] io::Error),
    #[error("unpacking {0}: {1}")]
    Unpack(String, String),
}

pub type Result<T> = std::result::Result<T, Error>;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
pub enum Unpack {
    #[serde(rename = "zip")]
    Zip,
    #[serde(rename = "tar.gz")]
    TarGz,
}

#[derive(Debug, Clone, Deserialize)]
pub struct FileSpec {
    pub name: String,
    pub url: String,
    pub size: u64,
    pub sha256: String,
    #[serde(default)]
    pub unpack: Option<Unpack>,
    /// `windows` or `linux`; `None` for every system.
    #[serde(default)]
    pub os: Option<String>,
}

impl FileSpec {
    fn for_this_os(&self) -> bool {
        self.os.as_deref().is_none_or(|os| os == std::env::consts::OS)
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct Model {
    pub id: String,
    pub name: String,
    /// The app itself needs it (dictionaries, ffmpeg…): comes first and cannot be removed.
    #[serde(default)]
    pub part: bool,
    pub files: Vec<FileSpec>,
}

impl Model {
    /// The files this system needs.
    pub fn local_files(&self) -> impl Iterator<Item = &FileSpec> {
        self.files.iter().filter(|f| f.for_this_os())
    }

    /// Total download size on this system.
    pub fn size(&self) -> u64 {
        self.local_files().map(|f| f.size).sum()
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct Registry {
    pub models: Vec<Model>,
}

impl Registry {
    pub fn builtin() -> Self {
        serde_json::from_str(include_str!("../registry.json")).expect("registry.json is valid")
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Status {
    Missing,
    Partial { done: u64, total: u64 },
    Ready,
}

pub struct Models {
    dir: PathBuf,
    registry: Registry,
}

impl Models {
    pub fn new(dir: impl Into<PathBuf>, registry: Registry) -> Self {
        Self { dir: dir.into(), registry }
    }

    pub fn registry(&self) -> &Registry {
        &self.registry
    }

    fn model(&self, id: &str) -> Result<&Model> {
        self.registry.models.iter().find(|m| m.id == id).ok_or_else(|| Error::Unknown(id.into()))
    }

    /// Where the Model's files live once it is ready.
    pub fn folder(&self, id: &str) -> Result<PathBuf> {
        self.model(id).map(|m| self.dir.join(&m.id))
    }

    /// The folder, only when every file is in place.
    pub fn ready(&self, id: &str) -> Option<PathBuf> {
        matches!(self.status(id), Ok(Status::Ready)).then(|| self.dir.join(id))
    }

    pub fn status(&self, id: &str) -> Result<Status> {
        let model = self.model(id)?;
        let folder = self.dir.join(&model.id);
        let (mut done, mut total, mut all) = (0, 0, true);
        for f in model.local_files() {
            total += f.size;
            if is_done(&folder, f) {
                done += f.size;
            } else {
                all = false;
                done += part_len(&folder, f);
            }
        }
        Ok(if all {
            Status::Ready
        } else if done > 0 {
            Status::Partial { done, total }
        } else {
            Status::Missing
        })
    }

    /// Downloads whatever is missing. `progress(done, total)` counts bytes
    /// over the whole Model. Setting `pause` stops at the next chunk and
    /// keeps the part file.
    pub fn download(&self, id: &str, progress: &mut dyn FnMut(u64, u64), pause: &AtomicBool) -> Result<()> {
        let model = self.model(id)?;
        let folder = self.dir.join(&model.id);
        if !model.local_files().any(|f| is_done(&folder, f) || part_len(&folder, f) > 0) {
            // Whatever is there belongs to an older version of the app. A file still in use stays.
            let _ = fs::remove_dir_all(&folder);
        }
        fs::create_dir_all(&folder)?;
        let total = model.size();
        let mut base = 0;
        for f in model.local_files() {
            if f.sha256.len() != 64 {
                return Err(Error::NotPinned(f.name.clone()));
            }
            if !is_done(&folder, f) {
                fetch(&folder, f, &mut |n| progress(base + n, total), pause)?;
                finish(&folder, f)?;
            }
            base += f.size;
            progress(base, total);
        }
        Ok(())
    }

    pub fn remove(&self, id: &str) -> Result<()> {
        let folder = self.folder(id)?;
        match fs::remove_dir_all(&folder) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e.into()),
            _ => Ok(()),
        }
    }

    /// Bytes the Model takes on disk now (unpacked files and parts).
    pub fn disk_usage(&self, id: &str) -> u64 {
        self.folder(id).map(|f| dir_size(&f)).unwrap_or(0)
    }
}

fn part(folder: &Path, f: &FileSpec) -> PathBuf {
    folder.join(format!("{}.part", f.name))
}

fn marker(folder: &Path, f: &FileSpec) -> PathBuf {
    folder.join(format!("{}.ok", f.name))
}

fn part_len(folder: &Path, f: &FileSpec) -> u64 {
    fs::metadata(part(folder, f)).map(|m| m.len()).unwrap_or(0)
}

fn is_done(folder: &Path, f: &FileSpec) -> bool {
    match f.unpack {
        Some(_) => marker(folder, f).exists(),
        None => fs::metadata(folder.join(&f.name)).is_ok_and(|m| m.len() == f.size),
    }
}

fn fetch(folder: &Path, f: &FileSpec, progress: &mut dyn FnMut(u64), pause: &AtomicBool) -> Result<()> {
    let path = part(folder, f);
    let mut have = part_len(folder, f);
    if have > f.size {
        fs::remove_file(&path)?;
        have = 0;
    }
    if have == f.size {
        return Ok(());
    }
    let net = |e: ureq::Error| Error::Network(e.to_string());
    // A stalled connection must end in an error, so pausing and resuming keep working.
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .timeout_connect(Some(Duration::from_secs(20)))
        .timeout_recv_response(Some(Duration::from_secs(30)))
        .timeout_per_read(Some(Duration::from_secs(30)))
        .build()
        .into();
    let mut req = agent.get(&f.url);
    if have > 0 {
        req = req.header("Range", &format!("bytes={have}-"));
    }
    let resp = req.call().map_err(net)?;
    let mut out = if have > 0 && resp.status() == 206 {
        OpenOptions::new().append(true).open(&path)?
    } else {
        have = 0;
        File::create(&path)?
    };
    let mut body = resp.into_body();
    let mut reader = body.as_reader();
    let mut buf = vec![0u8; 64 * 1024];
    progress(have);
    loop {
        if pause.load(Ordering::SeqCst) {
            out.flush()?;
            return Err(Error::Paused);
        }
        let n = reader.read(&mut buf).map_err(|e| Error::Network(e.to_string()))?;
        if n == 0 {
            break;
        }
        out.write_all(&buf[..n])?;
        have += n as u64;
        progress(have);
    }
    out.flush()?;
    if have != f.size {
        return Err(Error::Network(format!("{} stopped at {have} of {} bytes", f.name, f.size)));
    }
    Ok(())
}

/// Checks the finished part, then renames or unpacks it.
fn finish(folder: &Path, f: &FileSpec) -> Result<()> {
    let path = part(folder, f);
    let mut hasher = Sha256::new();
    let mut file = File::open(&path)?;
    let mut buf = vec![0u8; 256 * 1024];
    loop {
        let n = file.read(&mut buf)?;
        if n == 0 {
            break;
        }
        hasher.update(&buf[..n]);
    }
    let hex: String = hasher.finalize().iter().map(|b| format!("{b:02x}")).collect();
    if hex != f.sha256 {
        fs::remove_file(&path)?;
        return Err(Error::Corrupt(f.name.clone()));
    }
    let unpack_err = |e: String| Error::Unpack(f.name.clone(), e);
    match f.unpack {
        None => fs::rename(&path, folder.join(&f.name))?,
        Some(Unpack::TarGz) => {
            let gz = flate2::read::GzDecoder::new(File::open(&path)?);
            tar::Archive::new(gz).unpack(folder).map_err(|e| unpack_err(e.to_string()))?;
            fs::remove_file(&path)?;
            File::create(marker(folder, f))?;
        }
        Some(Unpack::Zip) => {
            let mut zip = zip::ZipArchive::new(File::open(&path)?).map_err(|e| unpack_err(e.to_string()))?;
            zip.extract(folder).map_err(|e| unpack_err(e.to_string()))?;
            fs::remove_file(&path)?;
            File::create(marker(folder, f))?;
        }
    }
    Ok(())
}

fn dir_size(path: &Path) -> u64 {
    let Ok(entries) = fs::read_dir(path) else { return 0 };
    entries
        .flatten()
        .map(|e| match e.metadata() {
            Ok(m) if m.is_dir() => dir_size(&e.path()),
            Ok(m) => m.len(),
            Err(_) => 0,
        })
        .sum()
}
