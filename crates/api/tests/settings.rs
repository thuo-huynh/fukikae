//! The learner's choices through the API: valid values are kept, others are refused.
use std::path::PathBuf;

use fukikae_api::Api;

fn workdir(name: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("fukikae-settings-{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    d
}

fn value(api: &Api, key: &str) -> String {
    api.settings().unwrap().into_iter().find(|(k, _)| k == key).unwrap_or_else(|| panic!("no setting {key}")).1
}

fn row(dir: &std::path::Path, key: &str, value: &str) {
    let store = fukikae_store::Store::open(&dir.join("fukikae.sqlite")).unwrap();
    store.set_setting(key, value).unwrap();
}

#[test]
fn a_new_learner_starts_dark_with_the_night_theme() {
    let api = Api::open(&workdir("new"), None).unwrap();
    assert_eq!(value(&api, "theme"), "dark");
    assert_eq!(value(&api, "theme_night"), "night");
    assert_eq!(value(&api, "theme_day"), "day");
}

#[test]
fn a_learner_who_chose_light_before_the_themes_keeps_light() {
    let dir = workdir("old");
    row(&dir, "theme", "light");
    assert_eq!(value(&Api::open(&dir, None).unwrap(), "theme"), "light");
}

#[test]
fn a_refused_value_leaves_the_old_one() {
    let api = Api::open(&workdir("refuse"), None).unwrap();
    api.set_setting("theme_night", "nord").unwrap();
    for (key, bad) in [("theme_night", "day"), ("theme_night", ""), ("theme", "blue"), ("theme_day", "nord")] {
        assert!(api.set_setting(key, bad).is_err(), "{key}={bad}");
    }
    assert!(api.set_setting("unknown", "on").is_err());
    assert_eq!(value(&api, "theme_night"), "nord");
}

#[test]
fn a_damaged_row_reads_as_the_default() {
    let dir = workdir("damaged");
    row(&dir, "theme_night", "???");
    assert_eq!(value(&Api::open(&dir, None).unwrap(), "theme_night"), "night");
}
