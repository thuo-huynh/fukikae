//! The learner's own themes as files, to keep or to give to someone.
use std::path::Path;

use serde_json::{Map, Value, json};

use crate::settings::{is_color, is_theme};
use crate::{Api, ApiError, Result};

const OWN_THEMES: &str = "own_themes";
const MOST: usize = 100;
/// What a file must hold, and what the learner calls it.
const COLORS: [(&str, &str); 6] =
    [("bg", "nền"), ("surface", "mặt nổi"), ("ink", "chữ"), ("accent", "nhấn"), ("glow1", "ánh trên"), ("glow2", "ánh dưới")];

fn refuse<T>(why: impl Into<String>) -> Result<T> {
    Err(ApiError::ThemeFile(why.into()))
}

/// The parts of a theme that a file holds, once they are all sound.
fn read(text: &str) -> Result<Map<String, Value>> {
    let Ok(Value::Object(file)) = serde_json::from_str(text) else { return refuse("file này không phải theme của Fukikae") };
    if !file.contains_key("name") || !file.contains_key("kind") {
        return refuse("file này không phải theme của Fukikae");
    }
    let mut theme = Map::new();
    let name: String = file["name"].as_str().unwrap_or_default().trim().chars().take(60).collect();
    if name.is_empty() {
        return refuse("theme chưa có tên");
    }
    theme.insert("name".into(), name.into());
    match file["kind"].as_str() {
        Some(kind @ ("dark" | "light")) => theme.insert("kind".into(), kind.into()),
        _ => return refuse("theme phải ghi rõ tối hay sáng"),
    };
    for (key, called) in COLORS {
        match file.get(key).and_then(Value::as_str) {
            None => return refuse(format!("thiếu màu {called}")),
            Some(c) if !is_color(c) => return refuse(format!("màu {called} không đúng dạng #RRGGBB")),
            Some(c) => theme.insert(key.into(), c.to_uppercase().into()),
        };
    }
    Ok(theme)
}

impl Api {
    fn own_themes(&self) -> Result<Vec<Value>> {
        Ok(serde_json::from_str(&self.setting(OWN_THEMES)?).expect("checked by the settings table"))
    }

    pub fn export_theme(&self, id: &str, to: &Path) -> Result<()> {
        let theme = self.own_themes()?.into_iter().find(|t| t["id"] == id).ok_or(ApiError::NotFound)?;
        let mut file = json!({ "app": "fukikae", "name": theme["name"], "kind": theme["kind"] });
        for (key, _) in COLORS {
            file[key] = theme[key].clone();
        }
        let text = serde_json::to_string_pretty(&file).expect("plain JSON");
        std::fs::write(to, text).map_err(|e| ApiError::File { path: to.display().to_string(), reason: e.to_string() })
    }

    /// Adds the theme in the file beside the learner's others, never over one, and returns its id.
    pub fn import_theme(&self, from: &Path) -> Result<String> {
        let failed = |e: std::io::Error| ApiError::File { path: from.display().to_string(), reason: e.to_string() };
        if std::fs::metadata(from).map_err(failed)?.len() > 64 * 1024 {
            return refuse("file này không phải theme của Fukikae");
        }
        let bytes = std::fs::read(from).map_err(failed)?;
        let mut theme = read(String::from_utf8_lossy(&bytes).trim_start_matches('\u{feff}'))?;

        let mut all = self.own_themes()?;
        if all.len() >= MOST {
            return refuse(format!("bạn đã có {MOST} theme, xoá bớt rồi thử lại"));
        }
        let name = theme["name"].as_str().unwrap_or_default().to_string();
        let taken = |n: &str| all.iter().any(|t| t["name"] == n);
        if taken(&name) {
            // The number must fit in the length a name may have.
            let short: String = name.chars().take(55).collect();
            let free = (2..).map(|n| format!("{short} {n}")).find(|n| !taken(n)).expect("fewer names than numbers");
            theme.insert("name".into(), free.into());
        }
        let id = (1..).map(|n| format!("own-{n}")).find(|id| all.iter().all(|t| t["id"] != id.as_str())).expect("fewer themes than numbers");
        theme.insert("id".into(), id.clone().into());
        all.push(Value::Object(theme));
        debug_assert!(all.iter().all(is_theme));
        self.set_setting(OWN_THEMES, &Value::Array(all).to_string())?;
        Ok(id)
    }
}
