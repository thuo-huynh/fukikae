use fukikae_api::models::{model_list, ModelState};
use fukikae_api::ApiError;
use fukikae_models::{Error, Models, Registry};

#[test]
fn every_builtin_model_is_listed_with_its_purpose_and_size() {
    let dir = tempfile::tempdir().unwrap();
    let list = model_list(&Models::new(dir.path(), Registry::builtin()));

    let ids: Vec<_> = list.iter().map(|m| m.id.as_str()).collect();
    let own: &[_] = if cfg!(windows) { &["words", "dictionary", "ytdlp", "pdf", "ffmpeg"] } else { &["words", "dictionary"] };
    assert_eq!(ids, [own, &["speech", "speech-light", "translation", "translation-best", "voice"]].concat());
    assert!(list.iter().all(|m| !m.purpose.is_empty() && m.part == own.contains(&m.id.as_str())));
    let voice = list.last().unwrap();
    assert_eq!(voice.state, ModelState::Missing);
    assert_eq!(voice.done, 0);
    assert!(voice.size > 80_000_000, "core + onnxruntime + dictionary + voice file");
    assert!(voice.purpose.contains("Đọc"));
}

#[test]
fn a_half_downloaded_model_shows_how_far_it_got() {
    let dir = tempfile::tempdir().unwrap();
    let models = Models::new(dir.path(), Registry::builtin());
    let folder = models.folder("voice").unwrap();
    std::fs::create_dir_all(&folder).unwrap();
    std::fs::write(folder.join("0.vvm.part"), vec![0u8; 1234]).unwrap();

    let voice = model_list(&models).into_iter().find(|m| m.id == "voice").unwrap();

    assert_eq!(voice.state, ModelState::Partial);
    assert_eq!(voice.done, 1234);
}

#[test]
fn model_errors_read_as_vietnamese_advice() {
    let corrupt: ApiError = Error::Corrupt("0.vvm".into()).into();
    assert!(corrupt.to_string().contains("Tải tiếp"));
    let paused: ApiError = Error::Paused.into();
    assert!(matches!(paused, ApiError::ModelPaused));
}
