//! The learner's own themes as files: what comes in is sound, and nothing is overwritten.
use std::path::{Path, PathBuf};

use fukikae_api::Api;
use serde_json::{Value, json};

fn workdir(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("fukikae-themes-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    d
}

fn sakura() -> Value {
    json!({"id":"own-9","name":"Sakura đêm","kind":"dark","bg":"#0F0A0D","surface":"#1E161B","ink":"#F8ECF1","accent":"#FF9EC4","glow1":"#C43E78","glow2":"#3B4FA8"})
}

fn own(api: &Api) -> Vec<Value> {
    let all = api.settings().unwrap();
    serde_json::from_str(&all.iter().find(|(k, _)| k == "own_themes").unwrap().1).unwrap()
}

fn with(dir: &Path, themes: &[Value]) -> Api {
    let api = Api::open(dir, None).unwrap();
    api.set_setting("own_themes", &json!(themes).to_string()).unwrap();
    api
}

#[test]
fn an_exported_theme_comes_back_on_another_pc() {
    let dir = workdir("trip");
    let file = dir.join("sakura.json");
    with(&dir.join("a"), &[sakura()]).export_theme("own-9", &file).unwrap();

    let other = Api::open(&dir.join("b"), None).unwrap();
    let id = other.import_theme(&file).unwrap();
    let mut wanted = sakura();
    wanted["id"] = json!(id);
    assert_eq!(own(&other), [wanted]);
}

#[test]
fn a_theme_with_a_name_already_used_is_added_beside_it() {
    let dir = workdir("same");
    let api = with(&dir, &[sakura()]);
    let file = dir.join("t.json");
    api.export_theme("own-9", &file).unwrap();
    let ids = [api.import_theme(&file).unwrap(), api.import_theme(&file).unwrap()];
    let all = own(&api);
    assert_eq!(all[0], sakura(), "the first one is untouched");
    assert_eq!(all.iter().map(|t| t["name"].as_str().unwrap()).collect::<Vec<_>>(), ["Sakura đêm", "Sakura đêm 2", "Sakura đêm 3"]);
    assert_ne!(ids[0], ids[1]);
}

#[test]
fn a_file_that_is_not_a_sound_theme_changes_nothing() {
    let dir = workdir("bad");
    let api = with(&dir, &[sakura()]);
    let without = |key: &str| {
        let mut t = sakura();
        t.as_object_mut().unwrap().remove(key);
        t.to_string()
    };
    let mut odd = sakura();
    odd["ink"] = json!("white");
    for (text, says) in [
        ("{ not json".to_string(), "không phải theme"),
        ("[1, 2]".into(), "không phải theme"),
        (r#"{"version":3}"#.into(), "không phải theme"),
        (without("accent"), "thiếu màu nhấn"),
        (odd.to_string(), "màu chữ không đúng dạng"),
        ("x".repeat(70_000), "không phải theme"),
    ] {
        let file = dir.join("bad.json");
        std::fs::write(&file, &text).unwrap();
        let error = api.import_theme(&file).unwrap_err().to_string();
        assert!(error.contains(says), "{error}");
    }
    assert!(api.import_theme(&dir.join("missing.json")).is_err());
    assert_eq!(own(&api), [sakura()]);
}

#[test]
fn a_damaged_theme_is_left_out_and_the_others_stay() {
    let dir = workdir("damaged");
    drop(Api::open(&dir, None).unwrap());
    let store = fukikae_store::Store::open(&dir.join("fukikae.sqlite")).unwrap();
    store.set_setting("own_themes", &json!([{"id":"own-1","name":"Hỏng"}, sakura()]).to_string()).unwrap();
    assert_eq!(own(&Api::open(&dir, None).unwrap()), [sakura()]);
}
