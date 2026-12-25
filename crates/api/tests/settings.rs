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
    for (key, bad) in [("theme_night", "day"), ("theme_night", "own-"), ("theme_night", ""), ("theme", "blue"), ("theme_day", "nord")] {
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

#[test]
fn each_kind_of_setting_takes_good_values_and_refuses_bad_ones() {
    let api = Api::open(&workdir("kinds"), None).unwrap();
    let theme = r##"[{"id":"own-1","name":"Sakura đêm","kind":"dark","bg":"#0F0A0D","surface":"#1E161B","ink":"#F8ECF1","accent":"#FF9EC4","glow1":"#C43E78","glow2":"#3B4FA8"}]"##;
    for (key, good, bad) in [
        ("ui_scale", "150", &["151", "79", "", "1e2", "+90", "chín mươi"][..]),
        ("glow_lap", "10", &["9", "91"]),
        ("speed", "50", &["49", "151", "0.5"]),
        ("loops", "10", &["0", "11"]),
        ("daily_cards", "20", &["19", "301"]),
        ("accent_color", "#ff8fc0", &["#ff8fc", "red", "#gggggg", "url(x)"]),
        ("shortcuts", r#"{"next":"Ctrl+ArrowRight"}"#, &["", "[]", r#"{"next":1}"#, "{"]),
        ("own_themes", theme, &["{}", r#"[{"id":"own-1"}]"#, "[", r#"[{"id":"night"}]"#]),
        ("reminder_time", "07:05", &["7:5", "24:00", "12:60", ""]),
        ("voice", "3", &["ba", "-1"]),
        ("radius", "round", &["10px"]),
    ] {
        api.set_setting(key, good).unwrap_or_else(|e| panic!("{key}={good}: {e}"));
        for bad in bad {
            assert!(api.set_setting(key, bad).is_err(), "{key}={bad}");
        }
        assert_eq!(value(&api, key), good);
    }
}

#[test]
fn an_own_theme_can_be_chosen_and_travels_with_the_backup() {
    let dir = workdir("backup");
    let theme = r##"[{"id":"own-7","name":"Biển","kind":"light","bg":"#FFFFFF","surface":"#FFFFFF","ink":"#111111","accent":"#004488","glow1":"#AACCEE","glow2":"#CCEEDD"}]"##;
    let api = Api::open(&dir.join("a"), None).unwrap();
    api.set_setting("own_themes", theme).unwrap();
    api.set_setting("theme_day", "own-7").unwrap();
    api.set_setting("shortcuts", r#"{"play":"P"}"#).unwrap();
    api.export(&dir.join("b.sqlite")).unwrap();
    Api::restore(&dir.join("new"), &dir.join("b.sqlite")).unwrap();
    let restored = Api::open(&dir.join("new"), None).unwrap();
    assert_eq!(value(&restored, "theme_day"), "own-7");
    assert_eq!(value(&restored, "own_themes"), theme);
    assert_eq!(value(&restored, "shortcuts"), r#"{"play":"P"}"#);
}

#[test]
fn damaged_shortcuts_and_themes_read_as_none() {
    let dir = workdir("damaged-json");
    row(&dir, "shortcuts", "{\"play\":");
    row(&dir, "own_themes", "null");
    let api = Api::open(&dir, None).unwrap();
    assert_eq!(value(&api, "shortcuts"), "{}");
    assert_eq!(value(&api, "own_themes"), "[]");
}
