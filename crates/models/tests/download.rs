//! Model downloads against a tiny local HTTP server that honours Range.

use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};

use fukikae_models::{Error, FileSpec, Model, Models, Registry, Status, Unpack};
use sha2::{Digest, Sha256};

struct Server {
    base: String,
    /// Range start of every request, 0 when there was none.
    starts: Arc<Mutex<Vec<u64>>>,
}

/// Serves `files` (path → bytes). When `cut_after` is set, the first
/// response is cut off after that many body bytes.
fn serve(files: Vec<(&'static str, Vec<u8>)>, cut_after: Option<usize>) -> Server {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}", listener.local_addr().unwrap());
    let starts = Arc::new(Mutex::new(Vec::new()));
    let seen = starts.clone();
    let served = Arc::new(AtomicUsize::new(0));
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let mut stream = stream.unwrap();
            let mut reader = BufReader::new(stream.try_clone().unwrap());
            let mut first = String::new();
            reader.read_line(&mut first).unwrap();
            let path = first.split_whitespace().nth(1).unwrap_or("/").to_string();
            let mut start = 0u64;
            loop {
                let mut line = String::new();
                if reader.read_line(&mut line).unwrap() == 0 || line == "\r\n" {
                    break;
                }
                let lower = line.to_ascii_lowercase();
                if let Some(r) = lower.strip_prefix("range: bytes=") {
                    start = r.trim().trim_end_matches('-').parse().unwrap();
                }
            }
            seen.lock().unwrap().push(start);
            let Some((_, body)) = files.iter().find(|(p, _)| *p == path) else {
                let _ = stream.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n");
                continue;
            };
            let rest = &body[start as usize..];
            let head = if start > 0 {
                format!(
                    "HTTP/1.1 206 Partial Content\r\nContent-Length: {}\r\nContent-Range: bytes {}-{}/{}\r\nConnection: close\r\n\r\n",
                    rest.len(), start, body.len() - 1, body.len()
                )
            } else {
                format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", rest.len())
            };
            stream.write_all(head.as_bytes()).unwrap();
            let n = served.fetch_add(1, Ordering::SeqCst);
            match cut_after {
                Some(cut) if n == 0 => {
                    let _ = stream.write_all(&rest[..cut]);
                }
                _ => {
                    let _ = stream.write_all(rest);
                }
            }
        }
    });
    Server { base, starts }
}

fn sha(bytes: &[u8]) -> String {
    Sha256::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

fn body(n: usize) -> Vec<u8> {
    (0..n).map(|i| (i * 7 % 251) as u8).collect()
}

fn file(server: &Server, name: &str, bytes: &[u8]) -> FileSpec {
    FileSpec {
        name: name.into(),
        url: format!("{}/{name}", server.base),
        size: bytes.len() as u64,
        sha256: sha(bytes),
        unpack: None,
        os: None,
    }
}

fn registry(files: Vec<FileSpec>) -> Registry {
    Registry { models: vec![Model { id: "speech".into(), name: "Speech".into(), part: false, files }] }
}

fn never() -> AtomicBool {
    AtomicBool::new(false)
}

#[test]
fn a_downloaded_model_is_ready_and_its_files_are_in_its_folder() {
    let a = body(10_000);
    let b = body(300);
    let server = serve(vec![("/a.bin", a.clone()), ("/b.json", b.clone())], None);
    let dir = tempfile::tempdir().unwrap();
    let models = Models::new(dir.path(), registry(vec![file(&server, "a.bin", &a), file(&server, "b.json", &b)]));

    assert_eq!(models.status("speech").unwrap(), Status::Missing);
    let mut last = (0, 0);
    models.download("speech", &mut |done, total| last = (done, total), &never()).unwrap();

    assert_eq!(models.status("speech").unwrap(), Status::Ready);
    assert_eq!(last, (10_300, 10_300));
    let folder = models.folder("speech").unwrap();
    assert_eq!(std::fs::read(folder.join("a.bin")).unwrap(), a);
    assert_eq!(std::fs::read(folder.join("b.json")).unwrap(), b);
}

#[test]
fn a_paused_download_resumes_where_it_stopped() {
    let a = body(50_000);
    let server = serve(vec![("/a.bin", a.clone())], Some(20_000));
    let dir = tempfile::tempdir().unwrap();
    let reg = || registry(vec![file(&server, "a.bin", &a)]);

    // The connection drops part way: the bytes so far are kept.
    let first = Models::new(dir.path(), reg()).download("speech", &mut |_, _| {}, &never());
    assert!(first.is_err());
    assert_eq!(Models::new(dir.path(), reg()).status("speech").unwrap(), Status::Partial { done: 20_000, total: 50_000 });

    // A fresh start (as after an app restart) asks only for the rest.
    Models::new(dir.path(), reg()).download("speech", &mut |_, _| {}, &never()).unwrap();
    assert_eq!(*server.starts.lock().unwrap(), vec![0, 20_000]);
    assert_eq!(Models::new(dir.path(), reg()).status("speech").unwrap(), Status::Ready);
}

#[test]
fn pausing_stops_the_download_and_keeps_the_part() {
    let a = body(200_000);
    let server = serve(vec![("/a.bin", a.clone())], None);
    let dir = tempfile::tempdir().unwrap();
    let models = Models::new(dir.path(), registry(vec![file(&server, "a.bin", &a)]));
    let pause = AtomicBool::new(false);

    let res = models.download("speech", &mut |done, _| if done > 0 { pause.store(true, Ordering::SeqCst) }, &pause);

    assert!(matches!(res, Err(Error::Paused)));
    assert!(matches!(models.status("speech").unwrap(), Status::Partial { .. }));
}

#[test]
fn a_file_whose_hash_does_not_match_is_refused_and_deleted() {
    let a = body(5_000);
    let server = serve(vec![("/a.bin", a.clone())], None);
    let dir = tempfile::tempdir().unwrap();
    let mut spec = file(&server, "a.bin", &a);
    spec.sha256 = sha(b"something else");
    let models = Models::new(dir.path(), registry(vec![spec]));

    let res = models.download("speech", &mut |_, _| {}, &never());

    assert!(matches!(res, Err(Error::Corrupt(name)) if name == "a.bin"));
    assert_eq!(models.status("speech").unwrap(), Status::Missing);
}

#[test]
fn archives_are_unpacked_into_the_model_folder() {
    let mut tgz = Vec::new();
    {
        let gz = flate2::write::GzEncoder::new(&mut tgz, flate2::Compression::fast());
        let mut tar = tar::Builder::new(gz);
        let data = b"dictionary";
        let mut h = tar::Header::new_gnu();
        h.set_size(data.len() as u64);
        h.set_mode(0o644);
        h.set_cksum();
        tar.append_data(&mut h, "dic-1.11/sys.dic", &data[..]).unwrap();
        tar.into_inner().unwrap().finish().unwrap();
    }
    let server = serve(vec![("/dic.tar.gz", tgz.clone())], None);
    let dir = tempfile::tempdir().unwrap();
    let mut spec = file(&server, "dic.tar.gz", &tgz);
    spec.unpack = Some(Unpack::TarGz);
    let models = Models::new(dir.path(), registry(vec![spec]));

    models.download("speech", &mut |_, _| {}, &never()).unwrap();

    let folder = models.folder("speech").unwrap();
    assert_eq!(std::fs::read(folder.join("dic-1.11/sys.dic")).unwrap(), b"dictionary");
    assert!(!folder.join("dic.tar.gz").exists(), "the archive is removed after unpacking");
    assert_eq!(models.status("speech").unwrap(), Status::Ready);
}

#[test]
fn removing_a_model_frees_its_folder() {
    let a = body(1_000);
    let server = serve(vec![("/a.bin", a.clone())], None);
    let dir = tempfile::tempdir().unwrap();
    let models = Models::new(dir.path(), registry(vec![file(&server, "a.bin", &a)]));
    models.download("speech", &mut |_, _| {}, &never()).unwrap();
    assert_eq!(models.disk_usage("speech"), 1_000);

    models.remove("speech").unwrap();

    assert_eq!(models.status("speech").unwrap(), Status::Missing);
    assert_eq!(models.disk_usage("speech"), 0);
}

#[test]
fn files_for_another_system_are_skipped() {
    let a = body(100);
    let server = serve(vec![("/a.bin", a.clone())], None);
    let dir = tempfile::tempdir().unwrap();
    let mut other = file(&server, "other.bin", &a);
    other.os = Some(if cfg!(windows) { "linux" } else { "windows" }.into());
    let models = Models::new(dir.path(), registry(vec![file(&server, "a.bin", &a), other]));

    models.download("speech", &mut |_, _| {}, &never()).unwrap();

    assert_eq!(models.status("speech").unwrap(), Status::Ready);
}

#[test]
fn unknown_models_are_an_error() {
    let dir = tempfile::tempdir().unwrap();
    let models = Models::new(dir.path(), Registry { models: vec![] });
    assert!(matches!(models.status("nope"), Err(Error::Unknown(_))));
}

#[test]
fn the_builtin_registry_pins_every_file() {
    let reg = Registry::builtin();
    let ids: Vec<_> = reg.models.iter().map(|m| m.id.as_str()).collect();
    assert_eq!(ids, ["words", "dictionary", "ytdlp", "pdf", "ffmpeg", "speech", "speech-light", "translation", "translation-best", "voice"]);
    let parts: Vec<_> = reg.models.iter().filter(|m| m.part).map(|m| m.id.as_str()).collect();
    assert_eq!(parts, ["words", "dictionary", "ytdlp", "pdf", "ffmpeg"]);
    for m in &reg.models {
        for f in &m.files {
            assert!(f.url.starts_with("https://"), "{}", f.name);
            assert!(f.size > 0, "{} has no size", f.name);
            assert!(!f.url.contains("latest"), "{} must stay the same file", f.url);
            assert_eq!(f.sha256.len(), 64, "{} has no sha256", f.name);
        }
    }
}

#[test]
fn a_new_version_replaces_the_files_of_the_old_one() {
    let a = body(1_000);
    let server = serve(vec![("/v2.bin", a.clone())], None);
    let dir = tempfile::tempdir().unwrap();
    let models = Models::new(dir.path(), registry(vec![file(&server, "v2.bin", &a)]));
    let folder = models.folder("speech").unwrap();
    std::fs::create_dir_all(folder.join("bin")).unwrap();
    std::fs::write(folder.join("bin/old.dll"), "old").unwrap();
    std::fs::write(folder.join("v1.zip.ok"), "").unwrap();
    assert_eq!(models.status("speech").unwrap(), Status::Missing);

    models.download("speech", &mut |_, _| {}, &never()).unwrap();

    assert_eq!(models.disk_usage("speech"), 1_000, "only the new file is left");
}
