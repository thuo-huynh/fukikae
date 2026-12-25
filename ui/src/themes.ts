// Themes: colours in, CSS variables out. The only place that knows colour values and the only
// place that computes contrast. Screens use the variables and never ask whether it is dark.

export type Kind = "dark" | "light";
/** The six colours a theme is made of. The rest is worked out when a theme does not name it. */
export const BASE = ["bg", "surface", "ink", "accent", "glow1", "glow2"] as const;
export type Base = (typeof BASE)[number];
export interface Theme extends Record<Base, string> {
  id: string;
  name: string;
  kind: Kind;
  mute?: string;
  onAccent?: string;
  subject?: string;
  verb?: string;
  phrase?: string;
}

const night = (id: string, name: string, bg: string, surface: string, ink: string, mute: string, accent: string, onAccent: string, glow1: string, glow2: string, more: Partial<Theme> = {}): Theme => ({
  id, name, kind: "dark", bg, surface, ink, mute, accent, onAccent, glow1, glow2, subject: "#7CC4FF", verb: "#FF9FCB", phrase: "#FFD45E", ...more,
});
const day = (...a: Parameters<typeof night>): Theme => ({ ...night(...a), kind: "light", subject: "#2570B8", verb: "#BE3072", phrase: "#866300", ...a[10] });

export const BUILT_IN: Theme[] = [
  night("night", "Đêm", "#0B0A0E", "#1A181F", "#F4F0EE", "#A9A3AD", "#FF7A55", "#230A02", "#C2412A", "#2D3F9C"),
  night("volt", "Volt", "#0C0B0A", "#1A1815", "#F3EDE4", "#A69E93", "#DDFF47", "#0F0D0B", "#A9CC1E", "#3E6B2A"),
  night("cloud", "Mây đêm", "#080A0E", "#141922", "#EAF2FA", "#97A6B8", "#7CD4FF", "#06121B", "#2E8FD0", "#3D48B8", { subject: "#8BE3A9" }),
  night("amoled", "AMOLED", "#000000", "#121212", "#F4F4F4", "#A8A8A8", "#FFFFFF", "#000000", "#5A5A5A", "#2E2E2E"),
  night("aurora", "Cực quang", "#070C0B", "#121C1A", "#E6F5F0", "#93ABA4", "#5CF2B8", "#02170F", "#17A47B", "#2B5FB3"),
  night("wisteria", "Tử đằng", "#0B090F", "#1A1622", "#F0EAF8", "#A79DB8", "#C6A2FF", "#150829", "#7A45D6", "#B03A8C"),
  night("sepia", "Sepia", "#15110D", "#241E17", "#EEE2CC", "#BBAA8E", "#E3A857", "#1C1206", "#A8702A", "#6B3A22", { phrase: "#BFDD7A" }),
  night("graphite", "Grafit", "#1B1D20", "#2A2D31", "#FFFFFF", "#C3C8CF", "#FFD166", "#1B1505", "#6E7F96", "#8A7340", { phrase: "#A5E08F" }),
  night("nord", "Nord", "#2E3440", "#353C4A", "#ECEFF4", "#B4BCCB", "#88C0D0", "#10191C", "#5E9DB0", "#4C6A92", { subject: "#A9D39B" }),
  day("day", "Ngày", "#F1F2F7", "#FFFFFF", "#1D1C25", "#575463", "#B5361A", "#FFFFFF", "#FFB59C", "#B7C5F7"),
  day("paper", "Giấy", "#F6F1E9", "#FFFFFF", "#1C1813", "#665D51", "#4F6300", "#FFFFFF", "#CDE25A", "#F2C08A"),
  day("pastel", "Pastel", "#F5F1FA", "#FFFFFF", "#241F33", "#595270", "#6A4BC4", "#FFFFFF", "#BFA6F5", "#F3B4D2"),
  day("snow", "Tuyết", "#ECEFF4", "#FFFFFF", "#232831", "#4C566A", "#2F5F9E", "#FFFFFF", "#9CC4EE", "#B9C9F2", { subject: "#17776A" }),
];

/** The learner's own, as stored. Rust has already left out the damaged ones. */
export const ownThemes = (stored: string): Theme[] => {
  try {
    return JSON.parse(stored);
  } catch {
    return [];
  }
};
export const isOwn = (t: Pick<Theme, "id">) => t.id.startsWith("own-");
/** `name`, or with a number when another theme has it. */
export function freeName(name: string, others: Theme[]): string {
  const taken = (n: string) => others.some((t) => t.name === n);
  if (!taken(name)) return name;
  let n = 2;
  while (taken(`${name} ${n}`)) n++;
  return `${name} ${n}`;
}

/** What a theme falls back to when the learner's choice is gone. */
export const FALLBACK: Record<Kind, string> = { dark: "night", light: "day" };
export const findTheme = (themes: Theme[], id: string, kind: Kind) => themes.find((t) => t.id === id && t.kind === kind) ?? BUILT_IN.find((t) => t.id === FALLBACK[kind])!;

// ---------- colour ----------

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const hex = (c: Rgb) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
/** `share` of `a` painted over `b`. */
const mix = (a: string, b: string, share: number): string => {
  const [x, y] = [rgb(a), rgb(b)];
  return hex(x.map((v, i) => v * share + y[i] * (1 - share)) as Rgb);
};
const luminance = (c: string) => {
  const [r, g, b] = rgb(c).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
/** WCAG contrast of two colours, 1 to 21. */
export const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
export const READABLE = 4.5;
const lowest = (c: string, on: string[]) => Math.min(...on.map((s) => contrast(c, s)));
/** `c` moved towards black or white, no further than it takes to be readable on every spot. */
function readable(c: string, on: string[], kind: Kind): string {
  const end = kind === "dark" ? "#FFFFFF" : "#000000";
  for (let share = 1; share > 0; share -= 0.03) {
    const m = mix(c, end, share);
    if (lowest(m, on) >= READABLE) return m;
  }
  return end;
}
/** The colour pairs a learner reads, with their contrast. The app itself adjusts the accent where it is text. */
export const pairs = (t: Theme): [string, string, string, number][] => [
  ["Chữ trên nền", t.ink, t.bg, contrast(t.ink, t.bg)],
  ["Chữ trên mặt nổi", t.ink, t.surface, contrast(t.ink, t.surface)],
  ["Màu nhấn trên nền", t.accent, t.bg, contrast(t.accent, t.bg)],
  ["Màu nhấn trên mặt nổi", t.accent, t.surface, contrast(t.accent, t.surface)],
];
/** The same colour a third of the way round the colour wheel, for the second glow. */
export const across = (c: string) => {
  const [r, g, b] = rgb(c);
  return hex([b, r, g]);
};
/** Text on a button of this colour. */
const textOn = (c: string) => {
  const best = contrast("#140C06", c) > contrast("#FFFFFF", c) ? "#140C06" : "#FFFFFF";
  return contrast(best, c) >= READABLE ? best : contrast("#000000", c) > contrast("#FFFFFF", c) ? "#000000" : "#FFFFFF";
};
/** The quieter text of a theme that does not name one. */
export const quieter = (t: Pick<Theme, "ink" | "bg">) => mix(t.ink, t.bg, 0.66);

// ---------- variables ----------

export type GlowLevel = "off" | "soft" | "medium" | "strong";
export interface Look {
  glow: GlowLevel;
  /** Replaces the theme's accent: the learner's own, or the video's. */
  accent?: string | null;
}

const GLOW: Record<GlowLevel, number> = { off: 0, soft: 0.5, medium: 1, strong: 1.5 };
const GLOW_BASE: Record<Kind, [number, number]> = { dark: [0.38, 0.34], light: [0.62, 0.55] };

/** Where each glow is strongest, alone and where the two drift over each other. */
function peaks(t: Theme, level: GlowLevel): { alpha: [number, number]; spots: string[] } {
  const spots = (a: [number, number]) => {
    const [one, two] = [mix(t.glow1, t.bg, a[0]), mix(t.glow2, t.bg, a[1])];
    return [one, two, mix(t.glow2, one, a[1])];
  };
  let alpha = GLOW_BASE[t.kind].map((a) => Math.min(1, a * GLOW[level])) as [number, number];
  // A bright glow is dimmed until the main text stays comfortable on it, with room for quieter text.
  const enough = Math.min(7, contrast(t.ink, t.bg) * 0.8);
  while (alpha[0] > 0.02 && lowest(t.ink, spots(alpha)) < enough) alpha = [alpha[0] * 0.92, alpha[1] * 0.92];
  return { alpha, spots: GLOW[level] === 0 ? [] : spots(alpha) };
}

const percent = (n: number) => `${(n * 100).toFixed(1)}%`;

export interface Resolved {
  vars: Record<string, string>;
  /** The replacing accent had to change to stay readable. */
  adjusted: boolean;
}

/** A theme and the learner's shared choices, as the CSS variables every screen uses. */
export function resolve(t: Theme, look: Look): Resolved {
  const glow = peaks(t, look.glow);
  const plain = [t.bg, t.surface, ...glow.spots];
  const accent = look.accent ? readable(look.accent, plain, t.kind) : t.accent;
  // The Line being played sits on a wash of the accent; text must hold there too.
  const spots = [...plain, ...plain.map((s) => mix(accent, s, 0.14))];
  const text = (c: string) => readable(c, spots, t.kind);
  return {
    adjusted: !!look.accent && accent !== look.accent.toUpperCase(),
    vars: {
      "--bg": t.bg,
      "--surface": t.surface,
      "--ink": t.ink,
      "--mute": text(t.mute ?? quieter(t)),
      "--accent": accent,
      "--on-accent": look.accent || !t.onAccent ? textOn(accent) : t.onAccent,
      "--accent-text": text(accent),
      "--subject": text(t.subject ?? (t.kind === "dark" ? "#7CC4FF" : "#2570B8")),
      "--verb": text(t.verb ?? (t.kind === "dark" ? "#FF9FCB" : "#BE3072")),
      "--phrase": text(t.phrase ?? (t.kind === "dark" ? "#FFD45E" : "#866300")),
      "--danger": text(t.kind === "dark" ? "#FF8B84" : "#B3261E"),
      "--glow-1": t.glow1,
      "--glow-2": t.glow2,
      "--glow-1-a": percent(glow.alpha[0]),
      "--glow-2-a": percent(glow.alpha[1]),
      "--hair": `color-mix(in srgb, ${t.ink} 12%, transparent)`,
      "--edge": `color-mix(in srgb, ${t.ink} ${t.kind === "dark" ? 24 : 28}%, transparent)`,
      "--scheme": t.kind,
      "color-scheme": t.kind,
    },
  };
}

// ---------- the installer ----------

/** What setup.exe draws itself with, `#RRGGBB` each. Its glows are already mixed with the background. */
export type InstallerColors = Record<"background" | "surface" | "text" | "muted" | "accent" | "onAccent" | "glow1" | "glow2", string>;
/** A theme as the installer wears it (ADR 0018): worked out here, so that it needs to know nothing of themes. */
export function installerColors(t: Theme, look: Look): InstallerColors {
  const { vars } = resolve(t, look);
  const { alpha } = peaks(t, look.glow);
  return {
    background: t.bg,
    surface: t.surface,
    text: t.ink,
    muted: vars["--mute"],
    accent: vars["--accent"],
    onAccent: vars["--on-accent"],
    glow1: mix(t.glow1, t.bg, alpha[0]),
    glow2: mix(t.glow2, t.bg, alpha[1]),
  };
}
