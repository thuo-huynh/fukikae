use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;
use std::sync::Arc;

use fukikae_media::Ffmpeg;
use fukikae_speech::{Error, Whisper};

fn model_dir() -> PathBuf {
    PathBuf::from(std::env::var("FUKIKAE_MODELS").expect("FUKIKAE_MODELS")).join("speech")
}

#[test]
fn a_folder_without_the_model_file_is_reported_missing() {
    let dir = std::env::temp_dir().join(format!("fk-speech-empty-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    assert!(matches!(Whisper::load(&dir), Err(Error::Missing)));
}

#[test]
#[ignore = "needs the speech Model in $FUKIKAE_MODELS"]
fn japanese_speech_becomes_timed_segments_as_they_finish() {
    let whisper = Whisper::load(&model_dir()).unwrap();
    let audio = Ffmpeg::from_path().speech_audio(Path::new("../media/tests/fixtures/spoken-ja.m4a")).unwrap();
    let mut streamed = Vec::new();

    let segments = whisper.transcribe(&audio, |s| streamed.push(s.clone()), Arc::new(AtomicBool::new(false))).unwrap();

    println!("{segments:#?}");
    assert_eq!(streamed, segments, "every segment is handed over as soon as it is ready");
    let text: String = segments.iter().map(|s| s.text.as_str()).collect();
    assert!(text.contains("京都"), "{text}");
    assert!(text.contains("静か"), "{text}");
    assert!(segments.windows(2).all(|w| w[0].end_ms <= w[1].start_ms + 10));
    assert!(segments.last().unwrap().end_ms <= 6_500);
}

#[test]
#[ignore = "needs the speech Model in $FUKIKAE_MODELS"]
fn a_cancelled_run_stops_with_cancelled() {
    let whisper = Whisper::load(&model_dir()).unwrap();
    let audio = Ffmpeg::from_path().speech_audio(Path::new("../media/tests/fixtures/spoken-ja.m4a")).unwrap();

    let res = whisper.transcribe(&audio, |_| {}, Arc::new(AtomicBool::new(true)));

    assert!(matches!(res, Err(Error::Cancelled)));
}
