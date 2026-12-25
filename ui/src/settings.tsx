// The learner's choices: loaded once, applied to the page, saved the moment they change.
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, errorText } from "./api";
import { useMedia } from "./media";
import { BUILT_IN, findTheme, resolve, type GlowLevel, type Kind, type Theme } from "./themes";
import type { Settings } from "./types";
import { useToast } from "./ui";

/** Used until Rust answers; the real defaults are in crates/api/src/settings.rs. */
export const DEFAULTS: Settings = {
  theme: "dark", theme_night: "night", theme_day: "day", own_themes: "[]", accent: "theme", accent_color: "#FF8A5C",
  glow: "medium", glow_motion: "clouds", glow_lap: "40", edge_light: "on", radius: "medium", timeline: "wave",
  ui_scale: "100", ui_font: "bricolage", compact_list: "off", sidebar: "open", shortcuts: "{}",
  ja_size: "m", ja_font: "gothic", default_furigana: "on", default_roles: "on", default_view: "both", auto_translate: "on",
  speed: "100", loops: "3", pause_on_lookup: "on", pause_after_line: "on", hide_unheard: "on", voice: "", daily_cards: "200", autoplay_example: "on",
  reminder: "off", reminder_time: "19:00", tray: "off", autostart: "off", mini_on_top: "on", mini_style: "wide",
};

/** Fonts that ship with the app, then ones every Windows has. */
export const UI_FONTS: Record<string, string> = {
  bricolage: "Bricolage Grotesque", vietnam: "Be Vietnam Pro", jetbrains: "JetBrains Mono", segoe: "Segoe UI", calibri: "Calibri", verdana: "Verdana",
};
/** Corner sizes: small things, blocks, dialogs, pills. */
const RADIUS: Record<string, [number, number, number, number]> = { square: [0, 0, 0, 0], slight: [4, 7, 10, 10], medium: [8, 14, 20, 999], round: [14, 22, 30, 999] };

interface Ctx {
  settings: Settings;
  set: (key: keyof Settings, value: string) => void;
  /** Reads everything again, after a backup was restored. */
  reload: () => void;
  /** Puts a theme on screen now, also when Windows would show the other kind. */
  showTheme: (t: Theme) => void;
  /** The theme on screen, and every theme there is. */
  theme: Theme;
  themes: Theme[];
  /** The CSS variables of the theme on screen. */
  colors: Record<string, string>;
}
const SettingsCtx = createContext<Ctx>({ settings: DEFAULTS, set: () => {}, reload: () => {}, showTheme: () => {}, theme: BUILT_IN[0], themes: BUILT_IN, colors: {} });
export const useSettings = () => useContext(SettingsCtx);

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

  const windowsDark = useMedia("(prefers-color-scheme: dark)");
  const kind: Kind = settings.theme === "system" ? (windowsDark ? "dark" : "light") : settings.theme === "light" ? "light" : "dark";
  const themes = BUILT_IN;
  const theme = findTheme(themes, kind === "dark" ? settings.theme_night : settings.theme_day, kind);

  const colors = useMemo(() => resolve(theme, { glow: settings.glow as GlowLevel }).vars, [theme, settings.glow]);

  useLayoutEffect(() => {
    if (!loaded) return;
    const root = document.documentElement;
    for (const [name, value] of Object.entries(colors)) root.style.setProperty(name, value);
    root.style.background = theme.bg;
    localStorage.setItem("fukikae:first-paint", JSON.stringify({ bg: theme.bg, scheme: theme.kind }));
    api.paintWindow(theme.bg).catch(() => {});
  }, [loaded, theme, colors]);

  const { radius, ui_font, compact_list, ja_size, ja_font, ui_scale } = settings;
  useLayoutEffect(() => {
    const root = document.documentElement;
    ["--r-s", "--r-m", "--r-l", "--r-full"].forEach((name, i) => root.style.setProperty(name, `${(RADIUS[radius] ?? RADIUS.medium)[i]}px`));
    root.style.setProperty("--ui", `"${UI_FONTS[ui_font] ?? UI_FONTS.bricolage}", "Segoe UI", sans-serif`);
    root.style.setProperty("--row-h", compact_list === "on" ? "48px" : "64px");
    root.style.setProperty("--line-pad", compact_list === "on" ? "5px" : "11px");
    root.dataset.jaSize = ja_size;
    if (ja_font === "mincho") root.style.setProperty("--jp", '"BIZ UDPMincho", "Yu Mincho", "MS PMincho", serif');
    else root.style.removeProperty("--jp");
  }, [radius, ui_font, compact_list, ja_size, ja_font]);
  useEffect(() => {
    if (loaded) api.setZoom(Number(ui_scale)).catch(() => {});
  }, [loaded, ui_scale]);

  const showTheme = useCallback(
    (t: Theme) => {
      set(t.kind === "dark" ? "theme_night" : "theme_day", t.id);
      if (t.kind !== kind) set("theme", t.kind);
    },
    [set, kind],
  );
  const value = useMemo(() => ({ settings, set, reload, showTheme, theme, themes, colors }), [settings, set, reload, showTheme, theme, themes, colors]);
  // Nothing is drawn in the wrong colours: the window already has last time's background.
  return <SettingsCtx.Provider value={value}>{loaded ? children : null}</SettingsCtx.Provider>;
}
