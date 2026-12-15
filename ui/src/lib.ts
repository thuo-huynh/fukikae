import { PDF_EXTS, SUBTITLE_EXTS, VIDEO_EXTS } from "./exts";

/** Index of the Line playing at `ms`: the last Line that has started. -1 before the first. */
export function lineAt(lines: { startMs: number }[], ms: number): number {
  let lo = 0;
  let hi = lines.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].startMs <= ms) {
      found = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

export function fmtTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

const vi1 = (n: number) => (Math.round(n * 10) / 10).toString().replace(".", ",");

/** How long until a Card comes back, as the grade buttons show it. */
export function fmtInterval(ms: number): string {
  const min = ms / 60_000;
  if (min < 1) return "< 1 phút";
  if (min < 60) return `${Math.round(min)} phút`;
  const h = min / 60;
  if (h < 24) return `${Math.round(h)} giờ`;
  const d = h / 24;
  if (d < 30) return `${Math.round(d)} ngày`;
  if (d < 365) return `${vi1(d / 30)} tháng`;
  return `${vi1(d / 365)} năm`;
}

const ext = (p: string) => (p.split(".").pop() ?? "").toLowerCase();

export function pickFiles(paths: string[]) {
  const videos: string[] = [];
  const subtitles: string[] = [];
  const pdfs: string[] = [];
  const ignored: string[] = [];
  for (const p of paths) {
    if (VIDEO_EXTS.includes(ext(p))) videos.push(p);
    else if (SUBTITLE_EXTS.includes(ext(p))) subtitles.push(p);
    else if (PDF_EXTS.includes(ext(p))) pdfs.push(p);
    else ignored.push(p);
  }
  return { videos, subtitles, pdfs, ignored };
}

export type ImportPlan =
  | { kind: "video"; files: string[] }
  | { kind: "pdf"; path: string }
  | { kind: "attach"; sourceId: number; files: string[] }
  | { kind: "none" };

/** What dropped or picked files do. Subtitles alone go to the Source being studied, if any. */
export function importPlan(paths: string[], studying: number | null): ImportPlan {
  const { videos, subtitles, pdfs } = pickFiles(paths);
  if (videos.length) return { kind: "video", files: [...videos, ...subtitles] };
  if (subtitles.length) return studying != null ? { kind: "attach", sourceId: studying, files: subtitles } : { kind: "video", files: subtitles };
  if (pdfs.length) return { kind: "pdf", path: pdfs[0] };
  return { kind: "none" };
}

export const savedKey = (lemma: string, reading: string) => `${lemma}|${reading}`;

export function isSavedWord(saved: Set<string>, w: { lemma: string; lemmaReading: string }) {
  return saved.has(savedKey(w.lemma, w.lemmaReading));
}

/** "574 MB", "1,3 GB": download sizes in Vietnamese number style. */
export function formatBytes(n: number): string {
  const one = (x: number) => x.toFixed(1).replace(".", ",");
  if (n >= 1e9) return `${one(n / 1e9)} GB`;
  if (n >= 1e7) return `${Math.round(n / 1e6)} MB`;
  return `${one(n / 1e6)} MB`;
}
