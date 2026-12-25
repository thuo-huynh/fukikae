// The learner's choices: loaded once, applied to the page, saved the moment they change.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, errorText } from "./api";
import { BUILT_IN, findTheme, resolve, type GlowLevel, type Kind, type Theme } from "./themes";
import type { Settings } from "./types";
import { useToast } from "./ui";

/** Used until Rust answers; the real defaults are in crates/api/src/settings.rs. */
export const DEFAULTS: Settings = {
  theme: "dark",
  theme_night: "night",
  theme_day: "day",
  ja_size: "m",
  default_furigana: "on",
  default_roles: "on",
};

interface Ctx {
  settings: Settings;
  set: (key: keyof Settings, value: string) => void;
  /** Reads everything again, after a backup was restored. */
  reload: () => void;
  /** The theme on screen, and every theme there is. */
  theme: Theme;
  themes: Theme[];
}
const SettingsCtx = createContext<Ctx>({ settings: DEFAULTS, set: () => {}, reload: () => {}, theme: BUILT_IN[0], themes: BUILT_IN });
export const useSettings = () => useContext(SettingsCtx);

/** Whether Windows is in dark mode right now. */
function useWindowsDark(): boolean {
  const query = useMemo(() => matchMedia("(prefers-color-scheme: dark)"), []);
  const [dark, setDark] = useState(query.matches);
  useEffect(() => {
    const on = () => setDark(query.matches);
    query.addEventListener("change", on);
    return () => query.removeEventListener("change", on);
  }, [query]);
  return dark;
}

export function SettingsProvider({ children }: { children: ReactNode }) {
  const toast = useToast();
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [loaded, setLoaded] = useState(false);
  const now = useRef(settings);
  now.current = settings;

  const reload = useCallback(() => {
    api.settings().then(
      (s) => {
        setSettings({ ...DEFAULTS, ...s });
        setLoaded(true);
      },
      () => setLoaded(true),
    );
  }, []);
  useEffect(reload, [reload]);

  const set = useCallback(
    (key: keyof Settings, value: string) => {
      const before = now.current[key];
      now.current = { ...now.current, [key]: value };
      setSettings(now.current);
      api.setSetting(key, value).catch((e) => {
        // Refused: show what is really stored.
        setSettings((s) => (s[key] === value ? { ...s, [key]: before } : s));
        toast(errorText(e));
      });
    },
    [toast],
  );

  const windowsDark = useWindowsDark();
  const kind: Kind = settings.theme === "system" ? (windowsDark ? "dark" : "light") : settings.theme === "light" ? "light" : "dark";
  const themes = BUILT_IN;
  const theme = findTheme(themes, kind === "dark" ? settings.theme_night : settings.theme_day, kind);

  useEffect(() => {
    if (!loaded) return;
    const root = document.documentElement;
    const { vars } = resolve(theme, { glow: "off" as GlowLevel });
    for (const [name, value] of Object.entries(vars)) root.style.setProperty(name, value);
    root.style.background = theme.bg;
    localStorage.setItem("fukikae:first-paint", JSON.stringify({ bg: theme.bg, scheme: theme.kind }));
    api.paintWindow(theme.bg).catch(() => {});
  }, [loaded, theme]);

  useEffect(() => {
    document.documentElement.dataset.jaSize = settings.ja_size;
  }, [settings.ja_size]);

  const value = useMemo(() => ({ settings, set, reload, theme, themes }), [settings, set, reload, theme, themes]);
  // Nothing is drawn in the wrong colours: the window already has last time's background.
  return <SettingsCtx.Provider value={value}>{loaded ? children : null}</SettingsCtx.Provider>;
}
