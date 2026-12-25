//! llama.cpp's server as a child process, reachable from this computer only.

use std::io::Read;
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::time::{Duration, Instant};

use serde_json::{json, Value};

use crate::{Error, Result};

const NAME: &str = if cfg!(windows) { "llama-server.exe" } else { "llama-server" };
/// Reading several GB from a slow disk takes a while.
const LOAD_TIMEOUT: Duration = Duration::from_secs(300);

pub struct Server {
    child: Child,
    url: String,
    key: String,
    agent: ureq::Agent,
    #[cfg(windows)]
    _job: windows::Job,
}

impl Server {
    /// With `gpu`, on the graphics card when llama.cpp finds one it can use.
    pub fn start(dir: &Path, gpu: bool) -> Result<Server> {
        let exe = find(dir, &|p| p.file_name().is_some_and(|n| n == NAME)).ok_or(Error::Missing("llama-server"))?;
        let model = find(dir, &|p| p.extension().is_some_and(|e| e == "gguf")).ok_or(Error::Missing("model.gguf"))?;
        let start = |e: std::io::Error| Error::Start(e.to_string());
        let port = TcpListener::bind("127.0.0.1:0").and_then(|l| l.local_addr()).map_err(start)?.port();
        // Any web page can reach a local port, so the server answers only to this key.
        let key = key();
        let mut cmd = Command::new(&exe);
        cmd.arg("-m")
            .arg(&model)
            .args(["--host", "127.0.0.1", "--port", &port.to_string(), "-c", "4096", "--parallel", "1", "--jinja"])
            .args(if gpu { &[][..] } else { &["--device", "none"][..] })
            .env("LLAMA_API_KEY", &key)
            .env("PATH", path_with_app_folder())
            .env("LD_LIBRARY_PATH", exe.parent().unwrap_or(dir))
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            // No console window, and the video being watched goes first.
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            const BELOW_NORMAL_PRIORITY_CLASS: u32 = 0x0000_4000;
            cmd.creation_flags(CREATE_NO_WINDOW | BELOW_NORMAL_PRIORITY_CLASS);
        }
        let child = cmd.spawn().map_err(start)?;
        let agent = ureq::Agent::config_builder().http_status_as_error(false).proxy(None).timeout_global(Some(Duration::from_secs(300))).build().into();
        let mut server = Server {
            #[cfg(windows)]
            _job: windows::Job::holding(&child).map_err(start)?,
            child,
            url: format!("http://127.0.0.1:{port}"),
            key,
            agent,
        };
        server.wait_until_loaded()?;
        Ok(server)
    }

    fn wait_until_loaded(&mut self) -> Result<()> {
        let started = Instant::now();
        while started.elapsed() < LOAD_TIMEOUT {
            if let Ok(Some(status)) = self.child.try_wait() {
                return Err(Error::Start(format!("it stopped with {status}")));
            }
            if self.agent.get(format!("{}/health", self.url)).call().is_ok_and(|r| r.status() == 200) {
                return Ok(());
            }
            std::thread::sleep(Duration::from_millis(200));
        }
        Err(Error::Start("the model took too long to load".into()))
    }

    /// Whether the process is gone.
    pub fn stopped(&mut self) -> bool {
        // A crash closes the connection a moment before the process ends.
        std::thread::sleep(Duration::from_millis(500));
        !matches!(self.child.try_wait(), Ok(None))
    }

    /// One question, answered without randomness so the same Line always reads the same.
    pub fn ask(&self, prompt: &str, max_tokens: usize) -> Result<String> {
        let failed = |e: String| Error::Server(e);
        let body = json!({ "messages": [{ "role": "user", "content": prompt }], "temperature": 0, "max_tokens": max_tokens });
        let mut answer = self
            .agent
            .post(format!("{}/v1/chat/completions", self.url))
            .header("Authorization", &format!("Bearer {}", self.key))
            .header("Content-Type", "application/json")
            .send(body.to_string())
            .map_err(|e| failed(e.to_string()))?;
        let mut text = String::new();
        answer.body_mut().as_reader().read_to_string(&mut text).map_err(|e| failed(e.to_string()))?;
        let json: Value = serde_json::from_str(&text).map_err(|e| failed(e.to_string()))?;
        json["choices"][0]["message"]["content"].as_str().map(str::to_string).ok_or_else(|| failed(format!("{}: {text}", answer.status())))
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.child.kill();
        // Windows deletes the files of a removed Model only once the process is gone.
        let _ = self.child.wait();
    }
}

/// The first file under `dir` that `wanted` accepts.
fn find(dir: &Path, wanted: &dyn Fn(&Path) -> bool) -> Option<PathBuf> {
    let entries: Vec<PathBuf> = std::fs::read_dir(dir).ok()?.flatten().map(|e| e.path()).collect();
    entries.iter().find(|p| p.is_file() && wanted(p)).cloned().or_else(|| entries.iter().filter(|p| p.is_dir()).find_map(|d| find(d, wanted)))
}

/// The Visual C++ runtime the server needs ships beside the app, not in the Model folder.
fn path_with_app_folder() -> std::ffi::OsString {
    let app = std::env::current_exe().ok().and_then(|p| p.parent().map(Path::to_path_buf));
    let path = std::env::var_os("PATH").unwrap_or_default();
    std::env::join_paths(app.into_iter().chain(std::env::split_paths(&path))).unwrap_or(path)
}

/// Different on every start; `RandomState` is seeded by the system.
fn key() -> String {
    use std::hash::{BuildHasher, RandomState};
    format!("{:016x}{:016x}", RandomState::new().hash_one(1), RandomState::new().hash_one(2))
}

#[cfg(windows)]
mod windows {
    use std::io;
    use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
    use std::process::Child;

    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation, SetInformationJobObject,
        JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };

    /// Ends the child when the app is gone, also after a crash: left alone, the server would
    /// keep more than a GB of memory.
    pub struct Job(#[allow(dead_code)] OwnedHandle);

    impl Job {
        pub fn holding(child: &Child) -> io::Result<Job> {
            // SAFETY: plain Win32 calls; the handle is checked before it is owned, and
            // `limits` outlives the call that reads it.
            unsafe {
                let raw = CreateJobObjectW(std::ptr::null(), std::ptr::null());
                if raw.is_null() {
                    return Err(io::Error::last_os_error());
                }
                let job = OwnedHandle::from_raw_handle(raw);
                let mut limits: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = std::mem::zeroed();
                limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
                let size = std::mem::size_of_val(&limits) as u32;
                if SetInformationJobObject(raw, JobObjectExtendedLimitInformation, (&raw const limits).cast(), size) == 0
                    || AssignProcessToJobObject(raw, child.as_raw_handle()) == 0
                {
                    return Err(io::Error::last_os_error());
                }
                Ok(Job(job))
            }
        }
    }
}
