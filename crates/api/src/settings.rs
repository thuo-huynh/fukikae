//! The learner's choices: a key, a default, and what counts as a valid value. The window sends
//! text; anything that does not pass its check is refused and the old value stays.
use crate::{Api, ApiError, Result};

use serde_json::Value;

enum Check {
    /// One of these.
    Choice(&'static [&'static str]),
    /// A built-in theme of this kind, or one of the learner's own ("own-…").
    Theme(&'static [&'static str]),
    /// A whole number between these two.
    Range(i64, i64),
    /// "#RRGGBB".
    Color,
    /// "HH:MM", 24 hours.
    Time,
    /// A VOICEVOX style number, or empty for the default voice.
    Voice,
    /// JSON: which key runs which action, {"play":"Space"}.
    Shortcuts,
    /// JSON: the learner's own themes.
    Themes,
}

struct Setting {
    key: &'static str,
    default: &'static str,
    check: Check,
}

const fn setting(key: &'static str, default: &'static str, check: Check) -> Setting {
    Setting { key, default, check }
}
const fn choice(key: &'static str, default: &'static str, of: &'static [&'static str]) -> Setting {
    setting(key, default, Check::Choice(of))
}
const fn on_off(key: &'static str, default: &'static str) -> Setting {
    choice(key, default, &["on", "off"])
}

/// Ids of the built-in themes; their colours live in the window (ui/src/themes.ts).
const NIGHT: &[&str] = &["night", "volt", "cloud", "amoled", "aurora", "wisteria", "sepia", "graphite", "nord"];
const DAY: &[&str] = &["day", "paper", "pastel", "snow"];

const SETTINGS: &[Setting] = &[
    // Look
    choice("theme", "dark", &["dark", "light", "system"]),
    setting("theme_night", "night", Check::Theme(NIGHT)),
    setting("theme_day", "day", Check::Theme(DAY)),
    setting("own_themes", "[]", Check::Themes),
    choice("accent", "theme", &["theme", "video", "own"]),
    setting("accent_color", "#FF8A5C", Check::Color),
    choice("glow", "medium", &["off", "soft", "medium", "strong"]),
    choice("glow_motion", "clouds", &["clouds", "lava", "still"]),
    setting("glow_lap", "40", Check::Range(10, 90)),
    on_off("edge_light", "on"),
    choice("radius", "medium", &["square", "slight", "medium", "round"]),
    choice("timeline", "wave", &["wave", "still", "line"]),
    setting("ui_scale", "100", Check::Range(80, 150)),
    choice("ui_font", "bricolage", &["bricolage", "vietnam", "jetbrains", "segoe", "calibri", "verdana"]),
    on_off("compact_list", "off"),
    choice("sidebar", "open", &["open", "closed"]),
    setting("shortcuts", "{}", Check::Shortcuts),
    // Subtitles
    choice("ja_size", "m", &["m", "l", "xl"]),
    choice("ja_font", "gothic", &["gothic", "mincho"]),
    on_off("default_furigana", "on"),
    on_off("default_roles", "on"),
    choice("default_view", "both", &["both", "vi", "jp"]),
    on_off("auto_translate", "on"),
    // Study and review. Speed is in percent.
    setting("speed", "100", Check::Range(50, 150)),
    setting("loops", "3", Check::Range(1, 10)),
    on_off("pause_on_lookup", "on"),
    on_off("pause_after_line", "on"),
    on_off("hide_unheard", "on"),
    setting("voice", "", Check::Voice),
    setting(DAILY_CARDS, "200", Check::Range(20, 300)),
    on_off("autoplay_example", "on"),
    // Windows
    on_off("reminder", "off"),
    setting("reminder_time", "19:00", Check::Time),
    on_off("tray", "off"),
    on_off("autostart", "off"),
    on_off("mini_on_top", "on"),
    choice("mini_style", "wide", &["strip", "square", "wide"]),
];
pub(crate) const DAILY_CARDS: &str = "daily_cards";

pub(crate) fn is_color(v: &str) -> bool {
    v.strip_prefix('#').is_some_and(|h| h.len() == 6 && h.bytes().all(|b| b.is_ascii_hexdigit()))
}

fn is_time(v: &str) -> bool {
    let two = |s: &str, max: u8| s.len() == 2 && s.bytes().all(|b| b.is_ascii_digit()) && s.parse::<u8>().is_ok_and(|n| n <= max);
    v.split_once(':').is_some_and(|(h, m)| two(h, 23) && two(m, 59))
}

fn is_own_id(v: &str) -> bool {
    v.strip_prefix("own-").is_some_and(|id| (1..=40).contains(&id.len()) && id.bytes().all(|b| b.is_ascii_alphanumeric()))
}

fn is_shortcuts(v: &str) -> bool {
    matches!(serde_json::from_str(v), Ok(Value::Object(m)) if m.len() <= 100 && m.values().all(|k| k.as_str().is_some_and(|k| (1..=40).contains(&k.len()))))
}

/// One damaged theme must not take the others with it.
fn without_damaged(themes: &str) -> String {
    match serde_json::from_str(themes) {
        Ok(Value::Array(all)) => Value::Array(all.into_iter().filter(is_theme).collect()).to_string(),
        _ => "[]".into(),
    }
}

pub(crate) fn is_theme(t: &Value) -> bool {
    let text = |key: &str| t[key].as_str().unwrap_or_default();
    is_own_id(text("id"))
        && (1..=60).contains(&text("name").trim().chars().count())
        && matches!(text("kind"), "dark" | "light")
        && ["bg", "surface", "ink", "accent", "glow1", "glow2"].iter().all(|c| is_color(text(c)))
}

impl Setting {
    fn accepts(&self, v: &str) -> bool {
        match self.check {
            Check::Choice(of) => of.contains(&v),
            Check::Theme(of) => of.contains(&v) || is_own_id(v),
            Check::Range(min, max) => v.bytes().all(|b| b.is_ascii_digit()) && v.parse().is_ok_and(|n: i64| (min..=max).contains(&n)),
            Check::Color => is_color(v),
            Check::Time => is_time(v),
            Check::Voice => v.is_empty() || (v.bytes().all(|b| b.is_ascii_digit()) && v.parse::<u32>().is_ok()),
            Check::Shortcuts => is_shortcuts(v),
            Check::Themes => matches!(serde_json::from_str(v), Ok(Value::Array(all)) if all.len() <= 100 && all.iter().all(is_theme)),
        }
    }
}

impl Api {
    /// Every setting with the learner's value, or the default when there is none or it no longer
    /// passes its check (an old backup, a damaged row).
    pub fn settings(&self) -> Result<Vec<(String, String)>> {
        SETTINGS.iter().map(|s| Ok((s.key.to_string(), self.value(s)?))).collect()
    }

    fn value(&self, s: &Setting) -> Result<String> {
        let kept = self.store.setting(s.key)?.map(|v| if matches!(s.check, Check::Themes) && !s.accepts(&v) { without_damaged(&v) } else { v });
        Ok(kept.filter(|v| s.accepts(v)).unwrap_or_else(|| s.default.to_string()))
    }

    /// One setting, for Rust's own use. The key must exist.
    pub fn setting(&self, key: &str) -> Result<String> {
        self.value(SETTINGS.iter().find(|s| s.key == key).expect("a known setting"))
    }

    pub fn set_setting(&self, key: &str, value: &str) -> Result<()> {
        if !SETTINGS.iter().any(|s| s.key == key && s.accepts(value)) {
            return Err(ApiError::Setting(format!("{key}={value}")));
        }
        Ok(self.store.set_setting(key, value)?)
    }
}
