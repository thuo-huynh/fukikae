use std::path::{Path, PathBuf};
use std::sync::atomic::AtomicBool;

use fukikae_core::lines::rough_phrases;
use fukikae_media::Ffmpeg;
use fukikae_speech::{Error, Heard, Recognizer};

fn model_dir() -> PathBuf {
    PathBuf::from(std::env::var("FUKIKAE_MODELS").expect("FUKIKAE_MODELS")).join("speech")
}

fn spoken() -> Vec<f32> {
    Ffmpeg::from_path().speech_audio(Path::new("../media/tests/fixtures/spoken-ja.m4a")).unwrap()
}

#[test]
fn a_folder_without_the_model_files_is_reported_missing() {
    let dir = std::env::temp_dir().join(format!("fk-speech-empty-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    assert!(matches!(Recognizer::load(&dir), Err(Error::Missing(_))));
}

#[test]
#[ignore = "needs the speech Model in $FUKIKAE_MODELS"]
fn japanese_speech_becomes_timed_lines_as_they_finish() {
    let recognizer = Recognizer::load(&model_dir()).unwrap();
    let mut told = Vec::new();
    let mut upto = 0;

    let lines = recognizer
        .transcribe(
            &spoken(),
            &rough_phrases,
            |h| match h {
                Heard::Line(l) => told.push(l.clone()),
                Heard::Upto(ms) => upto = ms,
            },
            &AtomicBool::new(false),
        )
        .unwrap();

    println!("{lines:#?}");
    assert_eq!(told, lines, "every Line is handed over");
    let text: String = lines.iter().map(|s| s.text.as_str()).collect();
    assert!(text.contains("京都"), "{text}");
    assert!(text.contains("静か"), "{text}");
    assert!(lines.windows(2).all(|w| w[0].end_ms <= w[1].start_ms));
    assert!(lines.last().unwrap().end_ms <= 6_500);
    assert!((5_000..7_000).contains(&upto), "{upto}");
}

#[test]
#[ignore = "needs the speech Model in $FUKIKAE_MODELS"]
fn silence_and_noise_give_no_lines() {
    let recognizer = Recognizer::load(&model_dir()).unwrap();
    let noise: Vec<f32> = (0..16_000 * 40u32).map(|i| ((i.wrapping_mul(2_654_435_761) >> 16) as f32 / 65_536.0 - 0.5) * 0.01).collect();
    for sound in [vec![0.0; 16_000 * 40], noise] {
        let lines = recognizer.transcribe(&sound, &rough_phrases, |_| {}, &AtomicBool::new(false)).unwrap();
        assert!(lines.is_empty(), "{lines:?}");
    }
}

#[test]
#[ignore = "needs the speech Model in $FUKIKAE_MODELS"]
fn a_cancelled_run_stops_with_cancelled() {
    let recognizer = Recognizer::load(&model_dir()).unwrap();
    let res = recognizer.transcribe(&spoken(), &rough_phrases, |_| {}, &AtomicBool::new(true));
    assert!(matches!(res, Err(Error::Cancelled)));
}
