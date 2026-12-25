//! What the app downloads by itself, decided from the files on disk.

use fukikae_models::{FileSpec, Model, Models, Plan, Registry, SPARE_BYTES};

const PLENTY: u64 = u64::MAX;

fn model(id: &str, size: u64) -> Model {
    let file = FileSpec { name: "m.bin".into(), url: String::new(), size, sha256: String::new(), unpack: None, os: None };
    Model { id: id.into(), name: id.into(), files: vec![file] }
}

/// Speech 300 bytes, translation 500, voice 100.
fn models(dir: &std::path::Path) -> Models {
    Models::new(dir, Registry { models: vec![model("speech", 300), model("translation", 500), model("voice", 100)] })
}

/// Puts `len` bytes of the Model on disk, as `m.bin` (whole) or `m.bin.part`.
fn put(dir: &std::path::Path, id: &str, name: &str, len: usize) {
    std::fs::create_dir_all(dir.join(id)).unwrap();
    std::fs::write(dir.join(id).join(name), vec![0; len]).unwrap();
}

#[test]
fn a_new_install_gets_voice_then_speech_then_translation() {
    let dir = tempfile::tempdir().unwrap();
    let m = models(dir.path());
    assert_eq!(m.auto_bytes(), (0, 900));
    assert_eq!(m.plan(PLENTY), Plan::Download("voice".into()));
    put(dir.path(), "voice", "m.bin", 100);
    assert_eq!(m.plan(PLENTY), Plan::Download("speech".into()));
    assert_eq!(m.auto_bytes(), (100, 900), "the total does not shrink as Models finish");
    put(dir.path(), "speech", "m.bin", 300);
    assert_eq!(m.plan(PLENTY), Plan::Download("translation".into()));
    put(dir.path(), "translation", "m.bin", 500);
    assert_eq!(m.plan(PLENTY), Plan::Nothing);
}

#[test]
fn a_model_the_learner_removed_does_not_come_back_until_asked_for() {
    let dir = tempfile::tempdir().unwrap();
    let m = models(dir.path());
    put(dir.path(), "voice", "m.bin", 100);
    m.remove("voice").unwrap();
    m.hold("voice").unwrap();

    // Also after a restart.
    let m = models(dir.path());
    assert_eq!(m.plan(PLENTY), Plan::Download("speech".into()));
    m.release("voice").unwrap();
    assert_eq!(m.plan(PLENTY), Plan::Download("voice".into()));
}

#[test]
fn a_pause_lasts_until_resumed() {
    let dir = tempfile::tempdir().unwrap();
    models(dir.path()).pause_auto().unwrap();
    let m = models(dir.path());
    assert_eq!(m.plan(PLENTY), Plan::Paused);
    m.resume_auto().unwrap();
    assert_eq!(m.plan(PLENTY), Plan::Download("voice".into()));
}

#[test]
fn too_little_room_says_how_much_to_free_and_counts_what_is_already_here() {
    let dir = tempfile::tempdir().unwrap();
    let m = models(dir.path());
    assert_eq!(m.plan(SPARE_BYTES + 850), Plan::NoSpace { short_by: 50 });
    put(dir.path(), "speech", "m.bin.part", 60);
    assert_eq!(m.auto_bytes(), (60, 900));
    assert_eq!(m.plan(SPARE_BYTES + 850), Plan::Download("voice".into()));
}
