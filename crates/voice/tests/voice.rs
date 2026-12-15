use std::path::PathBuf;

use fukikae_voice::{Error, Voice, DEFAULT_SPEAKER};

fn model_dir() -> PathBuf {
    PathBuf::from(std::env::var("FUKIKAE_MODELS").expect("FUKIKAE_MODELS")).join("voice")
}

#[test]
fn a_folder_without_the_voice_files_is_reported_missing() {
    let dir = tempfile::tempdir().unwrap();
    assert!(matches!(Voice::load(dir.path()), Err(Error::Missing(_))));
}

#[test]
#[ignore = "needs the voice Model in $FUKIKAE_MODELS"]
fn the_default_speaker_says_a_word_as_wav() {
    let voice = Voice::load(&model_dir()).unwrap();

    let wav = voice.speak("こんにちは", voice.default_style()).unwrap();

    assert_eq!(&wav[..4], b"RIFF");
    assert_eq!(&wav[8..12], b"WAVE");
    assert!(wav.len() > 20_000, "about a second of audio, got {} bytes", wav.len());
}

#[test]
#[ignore = "needs the voice Model in $FUKIKAE_MODELS"]
fn speakers_are_listed_with_their_credit() {
    let voice = Voice::load(&model_dir()).unwrap();

    let names: Vec<_> = voice.speakers().iter().map(|s| s.name.clone()).collect();

    assert!(names.contains(&DEFAULT_SPEAKER.to_string()), "{names:?}");
    let metan = voice.speakers().iter().find(|s| s.name == DEFAULT_SPEAKER).unwrap();
    assert_eq!(metan.credit(), "VOICEVOX:四国めたん");
    assert!(metan.styles.iter().any(|s| s.name == "ノーマル" && s.id == voice.default_style()));
}
