use fukikae_api::Api;

#[test]
fn an_exported_backup_restores_into_another_data_folder() {
    let dir = std::env::temp_dir().join(format!("fukikae-api-backup-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    let api = Api::open(&dir.join("a"), None).unwrap();
    api.set_setting("theme", "dark").unwrap();
    api.export(&dir.join("fukikae-backup.sqlite")).unwrap();

    let other = Api::open(&dir.join("b"), None).unwrap();
    drop(other); // the window closes its Api before restoring
    Api::restore(&dir.join("b"), &dir.join("fukikae-backup.sqlite")).unwrap();
    let restored = Api::open(&dir.join("b"), None).unwrap();
    assert!(restored.settings().unwrap().contains(&("theme".into(), "dark".into())));

    std::fs::write(dir.join("junk.sqlite"), b"not a database").unwrap();
    assert!(Api::restore(&dir.join("b"), &dir.join("junk.sqlite")).is_err());
    let still = Api::open(&dir.join("b"), None).unwrap();
    assert!(still.settings().unwrap().contains(&("theme".into(), "dark".into())), "a bad file leaves data alone");
}
