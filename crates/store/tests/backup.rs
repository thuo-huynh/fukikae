use fukikae_store::{NewSource, SourceKind, Store};

#[test]
fn a_backup_opens_as_a_store_with_the_same_data() {
    let dir = std::env::temp_dir().join(format!("fukikae-backup-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let store = Store::open(&dir.join("live.sqlite")).unwrap();
    store
        .add_source(&NewSource { kind: SourceKind::Text, title: "メモ".into(), origin_uri: "paste".into(), media_path: None, duration_ms: None })
        .unwrap();

    let out = dir.join("backup.sqlite");
    store.backup_to(&out).unwrap();
    // Overwrites an older backup at the same path.
    store.backup_to(&out).unwrap();

    let copy = Store::open(&out).unwrap();
    assert_eq!(copy.library().unwrap()[0].title, "メモ");
}

#[test]
fn a_backup_never_overwrites_the_live_database() {
    let dir = std::env::temp_dir().join(format!("fukikae-backup-live-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    let live = dir.join("live.sqlite");
    let store = Store::open(&live).unwrap();
    store
        .add_source(&NewSource { kind: SourceKind::Text, title: "メモ".into(), origin_uri: "paste".into(), media_path: None, duration_ms: None })
        .unwrap();

    assert!(store.backup_to(&live).is_err());
    assert_eq!(store.library().unwrap().len(), 1);
    assert_eq!(Store::open(&live).unwrap().library().unwrap().len(), 1);
}
