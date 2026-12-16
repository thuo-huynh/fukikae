//! yt-dlp is driven as a separate program (ADR 0009). A stand-in script plays its part.
#![cfg(unix)]
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant};

use fukikae_youtube::ytdlp::{classify, parse_progress, pick_tracks, YtDlp};
use fukikae_youtube::{Kind, YtError};

fn fixture(name: &str) -> String {
    std::fs::read_to_string(Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures").join(name)).unwrap()
}

/// A fake yt-dlp: `-J` prints the info fixture, `--write-subs` writes the captions fixture
/// for each asked language, `-f` prints progress and writes an audio file. Mode "bot" fails
/// like YouTube's bot check; "slow" hangs until killed. Each call's arguments go to
/// `args.log` beside the output folder. The scripts are written once, before any test spawns
/// one, so no fork can hold a script open for writing (ETXTBSY).
fn fake(mode: &str) -> YtDlp {
    static DIR: OnceLock<tempfile::TempDir> = OnceLock::new();
    let dir = DIR.get_or_init(|| {
        let d = tempfile::tempdir().unwrap();
        for m in ["ok", "bot", "slow"] {
            let body = format!(
                r#"#!/bin/sh
MODE="{m}"
OUT=""; LANGS=""; PREV=""
for a in "$@"; do
  [ "$PREV" = "-o" ] && OUT="$a"
  [ "$PREV" = "--sub-langs" ] && LANGS="$a"
  PREV="$a"
done
[ -n "$OUT" ] && echo "$@" >> "$(dirname "$(dirname "$OUT")")/args.log"
if [ "$MODE" = bot ]; then echo "WARNING: something" >&2; echo "ERROR: [youtube] abc: Sign in to confirm you're not a bot. Use --cookies" >&2; exit 1; fi
if [ "$MODE" = slow ]; then sleep 30; exit 0; fi
case " $* " in
  *" -J "*) cat "{info}" ;;
  *" --write-subs "*) for l in $(echo "$LANGS" | tr , ' '); do cp "{caps}" "$(echo "$OUT" | sed "s/%(ext)s/$l.json3/")"; done ;;
  *" -f "*) echo "FKP 1000 NA 4000"; echo "FKP 4000 4000 NA"; printf 'm4a' > "$(echo "$OUT" | sed "s/%(ext)s/m4a/")" ;;
esac
"#,
                info = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/ytdlp-info.json").display(),
                caps = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/captions.json3").display(),
            );
            let script = d.path().join(m);
            std::fs::write(&script, body).unwrap();
            std::fs::set_permissions(&script, std::fs::Permissions::from_mode(0o755)).unwrap();
        }
        d
    });
    YtDlp { exe: dir.path().join(mode), ffmpeg_dir: None }
}

fn args(dir: &Path) -> String {
    std::fs::read_to_string(dir.join("args.log")).unwrap_or_default()
}

#[test]
fn speech_recognition_of_the_original_audio_and_a_real_vietnamese_track_are_picked() {
    let p = pick_tracks(&fixture("ytdlp-info.json")).unwrap();

    assert_eq!(p.title, "京都のお寺");
    assert_eq!(p.duration_ms, Some(61_500));
    assert_eq!(p.ja, Some((Kind::Auto, "ja-orig".to_string())));
    assert_eq!(p.vi.as_deref(), Some("vi"));
}

#[test]
fn a_manual_japanese_track_wins_and_machine_vietnamese_is_skipped() {
    let info = r#"{"title":"t","subtitles":{"ja":[{}]},"automatic_captions":{"ja-orig":[{}],"vi":[{}]}}"#;

    let p = pick_tracks(info).unwrap();

    assert_eq!(p.ja, Some((Kind::Manual, "ja".to_string())));
    assert_eq!(p.vi, None);
}

#[test]
fn progress_lines_use_the_estimate_when_the_total_is_unknown() {
    assert_eq!(parse_progress("FKP 1000 NA 4000"), Some((1000, 4000)));
    assert_eq!(parse_progress("FKP 4000 4000 NA"), Some((4000, 4000)));
    assert_eq!(parse_progress("[download] 10%"), None);
}

#[test]
fn the_bot_check_is_reported_as_unplayable() {
    let e = classify("WARNING: x\nERROR: [youtube] abc: Sign in to confirm you're not a bot. Use --cookies\n");

    assert!(matches!(e, YtError::Unplayable(m) if m.starts_with("abc: Sign in")));
}

#[test]
fn captions_come_from_the_files_yt_dlp_writes() {
    let dir = tempfile::tempdir().unwrap();
    let y = fake("ok");
    let work = dir.path().join("work");

    let c = y.captions("abc123def45", &work).unwrap();

    assert_eq!(c.title, "京都のお寺");
    let (kind, ja) = c.ja.unwrap();
    assert_eq!(kind, Kind::Auto);
    assert!(!ja.is_empty());
    assert!(c.vi.is_some());
    let a = args(dir.path());
    assert!(a.contains("--sub-langs ja-orig,vi") && a.contains("--write-auto-subs"), "{a}");
    assert_eq!(std::fs::read_dir(&work).unwrap().count(), 0, "caption files are removed");
}

#[test]
fn only_the_audio_is_downloaded_and_progress_is_reported() {
    let dir = tempfile::tempdir().unwrap();
    let y = fake("ok");
    let out = dir.path().join("audio");
    let mut seen = Vec::new();

    let file: PathBuf = y.audio("abc123def45", &out, &mut |d, t| seen.push((d, t)), &AtomicBool::new(false)).unwrap();

    assert_eq!(file, out.join("abc123def45.m4a"));
    assert_eq!(seen.first(), Some(&(1000, 4000)));
    assert_eq!(seen.last(), Some(&(3, 3)), "the final call reports the finished file");
    assert!(args(dir.path()).contains("-f ba[ext=m4a]/ba"));
}

#[test]
fn a_refused_video_fails_with_youtubes_reason() {
    let dir = tempfile::tempdir().unwrap();
    let y = fake("bot");

    let e = y.audio("abc123def45", &dir.path().join("a"), &mut |_, _| {}, &AtomicBool::new(false)).unwrap_err();

    assert!(matches!(e, YtError::Unplayable(_)), "{e:?}");
}

#[test]
fn cancel_stops_yt_dlp_quickly() {
    let dir = tempfile::tempdir().unwrap();
    let y = fake("slow");
    let cancel = Arc::new(AtomicBool::new(false));
    let c2 = cancel.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(300));
        c2.store(true, Ordering::Relaxed);
    });
    let t = Instant::now();

    let e = y.audio("abc123def45", &dir.path().join("a"), &mut |_, _| {}, &cancel).unwrap_err();

    assert!(matches!(e, YtError::Cancelled));
    assert!(t.elapsed() < Duration::from_secs(5));
}

/// Needs youtube.com and a real yt-dlp: `FUKIKAE_YTDLP=/path/yt-dlp cargo test -p fukikae-youtube -- --ignored live_ytdlp`.
#[test]
#[ignore]
fn live_ytdlp_captions_and_audio() {
    let id = std::env::var("FUKIKAE_YT_ID").unwrap_or_else(|_| "s_9HjSpxPj8".into());
    let y = YtDlp { exe: std::env::var("FUKIKAE_YTDLP").unwrap_or_else(|_| "yt-dlp".into()).into(), ffmpeg_dir: None };
    let dir = tempfile::tempdir().unwrap();

    let c = y.captions(&id, &dir.path().join("caps")).unwrap();
    println!("{} {:?} ja={:?} vi={:?}", c.title, c.duration_ms, c.ja.as_ref().map(|(k, v)| (*k, v.len())), c.vi.as_ref().map(Vec::len));
    assert!(!c.title.is_empty());

    let file = y.audio(&id, &dir.path().join("audio"), &mut |_, _| {}, &AtomicBool::new(false)).unwrap();
    let len = std::fs::metadata(&file).unwrap().len();
    println!("audio {} {len} bytes", file.display());
    assert!(len > 50_000);
}
