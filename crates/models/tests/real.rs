//! Downloads the real Models into $FUKIKAE_MODELS (models-smoke workflow).

use std::sync::atomic::AtomicBool;

use fukikae_models::{Models, Registry, Status};

#[test]
#[ignore = "downloads about 1.6 GB; run by the models-smoke workflow"]
fn every_builtin_model_downloads_and_verifies() {
    let dir = std::env::var("FUKIKAE_MODELS").expect("FUKIKAE_MODELS");
    let models = Models::new(dir, Registry::builtin());
    for m in &Registry::builtin().models {
        models.download(&m.id, &mut |_, _| {}, &AtomicBool::new(false)).unwrap();
        assert_eq!(models.status(&m.id).unwrap(), Status::Ready, "{}", m.id);
        println!("{} ready, {} bytes on disk", m.id, models.disk_usage(&m.id));
    }
}
