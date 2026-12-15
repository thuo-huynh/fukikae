use std::path::Path;

use fukikae_media::Ffmpeg;

#[test]
fn speech_audio_comes_out_as_16khz_mono_samples() {
    let samples = Ffmpeg::from_path().speech_audio(Path::new("tests/fixtures/spoken-ja.m4a")).unwrap();

    // About 6 s: two spoken sentences with a second of silence between them.
    let secs = samples.len() as f32 / 16_000.0;
    assert!((5.5..6.5).contains(&secs), "{secs} s");
    assert!(samples.iter().all(|s| (-1.0..=1.0).contains(s)));
    assert!(samples.iter().any(|s| s.abs() > 0.1), "not silent");
}
