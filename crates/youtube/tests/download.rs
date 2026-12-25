//! Audio download in `range=` chunks, against a local server.
use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::sync::atomic::AtomicBool;
use std::sync::{Arc, Mutex};

use fukikae_youtube::{download_stream, YtError};

/// Serves `body` at any path, honouring a `range=a-b` query parameter. Records each range asked for.
fn serve(body: Vec<u8>) -> (String, Arc<Mutex<Vec<String>>>) {
    let l = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}/videoplayback?itag=140", l.local_addr().unwrap());
    let seen = Arc::new(Mutex::new(Vec::new()));
    let log = seen.clone();
    std::thread::spawn(move || {
        for s in l.incoming() {
            let mut s = s.unwrap();
            let mut r = BufReader::new(s.try_clone().unwrap());
            let mut first = String::new();
            r.read_line(&mut first).unwrap();
            loop {
                let mut h = String::new();
                if r.read_line(&mut h).unwrap() == 0 || h == "\r\n" {
                    break;
                }
            }
            let path = first.split_whitespace().nth(1).unwrap().to_string();
            let range = path.split("range=").nth(1).unwrap_or("").to_string();
            log.lock().unwrap().push(range.clone());
            let (a, b) = range.split_once('-').map(|(a, b)| (a.parse::<usize>().unwrap(), b.parse::<usize>().unwrap())).unwrap();
            let part = &body[a..=b.min(body.len() - 1)];
            let _ = s.write_all(format!("HTTP/1.1 200 OK\r\nContent-Length: {}\r\nConnection: close\r\n\r\n", part.len()).as_bytes());
            let _ = s.write_all(part);
        }
    });
    (base, seen)
}

#[test]
fn the_stream_is_fetched_in_chunks_into_one_file() {
    let body: Vec<u8> = (0..25_000u32).map(|i| (i % 251) as u8).collect();
    let (url, seen) = serve(body.clone());
    let dir = tempfile::tempdir().unwrap();
    let dest = dir.path().join("a.m4a");
    let mut last = (0, 0);

    download_stream(&url, body.len() as u64, 10_000, &dest, &mut |d, t| last = (d, t), &AtomicBool::new(false)).unwrap();

    assert_eq!(std::fs::read(&dest).unwrap(), body);
    assert_eq!(*seen.lock().unwrap(), ["0-9999", "10000-19999", "20000-24999"]);
    assert_eq!(last, (25_000, 25_000));
}

#[test]
fn a_cancelled_download_leaves_no_file() {
    let body = vec![7u8; 30_000];
    let (url, _) = serve(body.clone());
    let dir = tempfile::tempdir().unwrap();
    let dest = dir.path().join("a.m4a");

    let res = download_stream(&url, body.len() as u64, 10_000, &dest, &mut |_, _| {}, &AtomicBool::new(true));

    assert!(matches!(res, Err(YtError::Cancelled)));
    assert!(!dest.exists());
    assert_eq!(std::fs::read_dir(dir.path()).unwrap().count(), 0, "the part file is removed too");
}

/// Needs youtube.com: `FUKIKAE_YT_ID=<id> cargo test -p fukikae-youtube -- --ignored live_audio`.
#[test]
#[ignore]
fn live_audio_of_a_video() {
    let id = std::env::var("FUKIKAE_YT_ID").unwrap_or_else(|_| "s_9HjSpxPj8".into());
    let dir = tempfile::tempdir().unwrap();
    let dest = dir.path().join("a.audio");
    let mut last = (0, 0);
    fukikae_youtube::download_audio(&id, &dest, &mut |d, t| last = (d, t), &AtomicBool::new(false)).unwrap();
    let len = std::fs::metadata(&dest).unwrap().len();
    println!("audio {len} bytes, progress {last:?}");
    assert!(len > 50_000);
    assert_eq!(last.0, last.1);
}

/// Answers every request with `status` and no body.
fn refuse(status: &'static str) -> String {
    let l = TcpListener::bind("127.0.0.1:0").unwrap();
    let base = format!("http://{}/videoplayback?itag=140", l.local_addr().unwrap());
    std::thread::spawn(move || {
        for s in l.incoming() {
            let mut s = s.unwrap();
            let mut r = BufReader::new(s.try_clone().unwrap());
            loop {
                let mut h = String::new();
                if r.read_line(&mut h).unwrap() == 0 || h == "\r\n" {
                    break;
                }
            }
            let _ = s.write_all(format!("HTTP/1.1 {status}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").as_bytes());
        }
    });
    base
}

#[test]
fn an_error_status_is_youtube_refusing_not_the_network_failing() {
    let dir = tempfile::tempdir().unwrap();
    let get = |url: &str| download_stream(url, 100, 100, &dir.path().join("a.m4a"), &mut |_, _| {}, &AtomicBool::new(false)).unwrap_err();

    let refused = get(&refuse("429 Too Many Requests"));
    let offline = get("http://127.0.0.1:1/videoplayback?itag=140");

    assert!(matches!(&refused, YtError::Unplayable(m) if m.contains("429")), "{refused:?}");
    assert!(matches!(offline, YtError::Network(_)), "{offline:?}");
}
