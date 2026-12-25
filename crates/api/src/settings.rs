//! The learner's choices: a key, a default, and what counts as a valid value. The window sends
//! text; anything that does not pass its check is refused and the old value stays.
use crate::{Api, ApiError, Result};

enum Check {
    /// One of these.
    Choice(&'static [&'static str]),
    /// A built-in theme of this kind.
    Theme(&'static [&'static str]),
}

struct Setting {
    key: &'static str,
    default: &'static str,
    check: Check,
}

const fn choice(key: &'static str, default: &'static str, of: &'static [&'static str]) -> Setting {
    Setting { key, default, check: Check::Choice(of) }
}

const ON_OFF: &[&str] = &["on", "off"];
/// Ids of the built-in themes; their colours live in the window (ui/src/themes.ts).
const NIGHT: &[&str] = &["night", "volt", "cloud", "amoled", "aurora", "wisteria", "sepia", "graphite", "nord"];
const DAY: &[&str] = &["day", "paper", "pastel", "snow"];

const SETTINGS: &[Setting] = &[
    choice("theme", "dark", &["dark", "light", "system"]),
    Setting { key: "theme_night", default: "night", check: Check::Theme(NIGHT) },
    Setting { key: "theme_day", default: "day", check: Check::Theme(DAY) },
    choice("ja_size", "m", &["m", "l", "xl"]),
    choice("default_furigana", "on", ON_OFF),
    choice("default_roles", "on", ON_OFF),
];

impl Setting {
    fn accepts(&self, value: &str) -> bool {
        match self.check {
            Check::Choice(of) | Check::Theme(of) => of.contains(&value),
        }
    }
}

impl Api {
    /// Every setting with the learner's value, or the default when there is none or it no longer
    /// passes its check (an old backup, a damaged row).
    pub fn settings(&self) -> Result<Vec<(String, String)>> {
        SETTINGS
            .iter()
            .map(|s| {
                let value = self.store.setting(s.key)?.filter(|v| s.accepts(v)).unwrap_or_else(|| s.default.to_string());
                Ok((s.key.to_string(), value))
            })
            .collect()
    }

    pub fn set_setting(&self, key: &str, value: &str) -> Result<()> {
        if !SETTINGS.iter().any(|s| s.key == key && s.accepts(value)) {
            return Err(ApiError::Setting(format!("{key}={value}")));
        }
        Ok(self.store.set_setting(key, value)?)
    }
}
