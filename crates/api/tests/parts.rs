//! What works before the dictionaries are downloaded, and what changes when they arrive (ADR 0015).
use std::path::{Path, PathBuf};

use fukikae_api::models::{model_list, ModelState};
use fukikae_api::{parts, Api, ApiError};
use fukikae_models::{Models, Registry};

/// The dictionary as the download leaves it: unpacked, not built yet.
fn downloaded_dictionary(models: &Models) -> PathBuf {
    let dir = models.folder("dictionary").unwrap();
    std::fs::create_dir_all(&dir).unwrap();
    let archive = Registry::builtin().models.into_iter().find(|m| m.id == "dictionary").unwrap().files.remove(0).name;
    std::fs::write(dir.join(format!("{archive}.ok")), "").unwrap();
    std::fs::copy(Path::new(env!("CARGO_MANIFEST_DIR")).join("../dict/tests/fixtures/jmdict.json"), dir.join("jmdict-eng.json")).unwrap();
    dir
}

#[test]
fn lessons_open_before_the_app_can_split_words() {
    let dir = tempfile::tempdir().unwrap();
    let api = Api::open(dir.path()).unwrap();
    let id = api.add_text("", "お寺に行きました。").unwrap();

    let study = api.study(id).unwrap();
    assert!(!study.has_words);
    assert_eq!(study.lines[0].ja, "お寺に行きました。");
    assert!(study.lines[0].words.is_empty());
    assert!(!api.lookup("行く", "いく").unwrap().has_dictionary);
    let refused = api.dictation(study.lines[0].id, "おてら").unwrap_err();
    assert!(refused.to_string().contains("Chưa tải xong bộ tách từ"), "{refused}");
}

#[test]
fn a_downloaded_dictionary_is_built_once_and_used_without_a_restart() {
    let dir = tempfile::tempdir().unwrap();
    let models = Models::new(dir.path().join("models"), Registry::builtin());
    let mut api = Api::open(&dir.path().join("data")).unwrap();
    let folder = downloaded_dictionary(&models);
    let state = || model_list(&models).into_iter().find(|m| m.id == "dictionary").unwrap().state;
    assert_eq!(state(), ModelState::Partial, "not ready before it is built");

    parts::prepare(&models, "dictionary").unwrap();
    api.load_parts(&models).unwrap();

    assert_eq!(state(), ModelState::Ready);
    let found = api.lookup("行く", "いく").unwrap();
    assert!(found.has_dictionary);
    assert_eq!(found.entries.len(), 1);
    assert!(!folder.join("jmdict-eng.json").exists(), "the source is not kept");
    parts::prepare(&models, "dictionary").unwrap();
}

#[test]
fn a_dictionary_that_lost_its_file_is_downloaded_again() {
    let dir = tempfile::tempdir().unwrap();
    let models = Models::new(dir.path(), Registry::builtin());
    std::fs::remove_file(downloaded_dictionary(&models).join("jmdict-eng.json")).unwrap();

    assert!(matches!(parts::prepare(&models, "dictionary"), Err(ApiError::PartMissing(_))));

    assert!(models.wanted().contains(&"dictionary"));
}
