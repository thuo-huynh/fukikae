use fukikae_store::Store;

#[test]
fn reopening_a_database_keeps_data_and_does_not_rerun_migrations() {
    let dir = std::env::temp_dir().join(format!("fukikae-open-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join("data.sqlite");
    {
        let s = Store::open(&path).unwrap();
        s.set_setting("theme", "dark").unwrap();
    }
    let s = Store::open(&path).unwrap();
    assert_eq!(s.schema_version().unwrap(), 2);
    assert_eq!(s.setting("theme").unwrap().as_deref(), Some("dark"));
}
