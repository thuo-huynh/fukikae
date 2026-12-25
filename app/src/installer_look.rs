//! The colours of the learner's themes, left where setup.exe finds them (ADR 0016). The page works
//! them out; `app/installer/ui/src/look.rs` reads them.
use serde::Deserialize;

/// Beside the Library, so that uninstalling with the data takes it too.
pub const FILE: &str = "installer-theme.ini";

#[derive(Deserialize)]
#[serde(rename_all = "lowercase")]
enum Mode {
    Dark,
    Light,
    System,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Colors {
    background: String,
    surface: String,
    text: String,
    muted: String,
    accent: String,
    on_accent: String,
    glow1: String,
    glow2: String,
}

#[derive(Deserialize)]
pub struct InstallerLook {
    mode: Mode,
    dark: Colors,
    light: Colors,
}

impl Colors {
    fn section(&self, name: &str) -> Option<String> {
        let mut text = format!("[{name}]\r\n");
        for (key, value) in [
            ("background", &self.background),
            ("surface", &self.surface),
            ("text", &self.text),
            ("muted", &self.muted),
            ("accent", &self.accent),
            ("onAccent", &self.on_accent),
            ("glow1", &self.glow1),
            ("glow2", &self.glow2),
        ] {
            crate::color(value)?;
            text += &format!("{key}={value}\r\n");
        }
        Some(text)
    }
}

impl InstallerLook {
    /// `None` when something in it is not a colour.
    pub fn ini(&self) -> Option<String> {
        let mode = match self.mode {
            Mode::Dark => "dark",
            Mode::Light => "light",
            Mode::System => "system",
        };
        Some(format!("[fukikae]\r\nmode={mode}\r\n{}{}", self.dark.section("dark")?, self.light.section("light")?))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn look(accent: &str) -> InstallerLook {
        let colors = |background: &str| {
            serde_json::json!({ "background": background, "surface": "#1A181F", "text": "#F4F0EE", "muted": "#B3AEB7",
                "accent": accent, "onAccent": "#230A02", "glow1": "#511F19", "glow2": "#171C3E" })
        };
        serde_json::from_value(serde_json::json!({ "mode": "system", "dark": colors("#0B0A0E"), "light": colors("#F1F2F7") })).unwrap()
    }

    #[test]
    fn writes_what_the_installer_reads() {
        let ini = look("#FF7A55").ini().unwrap();
        assert!(ini.starts_with("[fukikae]\r\nmode=system\r\n[dark]\r\nbackground=#0B0A0E\r\n"), "{ini}");
        assert!(ini.contains("[light]\r\nbackground=#F1F2F7\r\n") && ini.contains("onAccent=#230A02\r\n"), "{ini}");
    }

    #[test]
    fn leaves_the_file_alone_when_it_is_not_a_colour() {
        assert!(look("red").ini().is_none());
        assert!(look("#FF7A55\r\n[light]").ini().is_none());
    }
}
