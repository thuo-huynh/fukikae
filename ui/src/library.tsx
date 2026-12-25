// The library, asked once per screen and shared by the sidebar, Home and Thư viện.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, errorText, onEvent } from "./api";
import type { IconName } from "./Icons";
import type { Home, Kind, LibraryItem, Origin } from "./types";

interface Ctx {
  home: Home | null;
  error: string | null;
  reload: () => void;
  setDue: (n: number) => void;
}
const LibraryCtx = createContext<Ctx>({ home: null, error: null, reload: () => {}, setDue: () => {} });
export const useLibrary = () => useContext(LibraryCtx);

/** `at` is the address: every move may follow a change (a Line studied, a word saved, a Card graded). */
export function LibraryProvider({ at, children }: { at: string; children: ReactNode }) {
  const [home, setHome] = useState<Home | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(() => {
    api.home().then(
      (h) => {
        setHome(h);
        setError(null);
      },
      (e) => setError(errorText(e)),
    );
  }, []);
  useEffect(reload, [reload, at]);
  useEffect(() => onEvent("cover-ready", reload), [reload]);
  const setDue = useCallback((dueCount: number) => setHome((h) => h && { ...h, dueCount }), []);
  const value = useMemo(() => ({ home, error, reload, setDue }), [home, error, reload, setDue]);
  return <LibraryCtx.Provider value={value}>{children}</LibraryCtx.Provider>;
}

export const KIND: Record<Kind, { label: string; icon: IconName }> = {
  localVideo: { label: "Video", icon: "film" },
  youtube: { label: "YouTube", icon: "yt" },
  pdf: { label: "PDF", icon: "doc" },
  text: { label: "Văn bản", icon: "text" },
};

const ORIGIN_JA: Record<Origin, string> = { embedded: "Nhật có sẵn trong video", file: "Nhật từ file", youtube: "Nhật từ YouTube", whisper: "Nhật tự tạo từ tiếng nói", machine: "Nhật" };
const ORIGIN_VI: Record<Origin, string> = { embedded: "Việt có sẵn", file: "Việt từ file", youtube: "Việt từ YouTube", whisper: "Việt", machine: "Việt dịch máy" };

/** Where the subtitles of a Source come from. */
export const subsLabel = (l: Pick<LibraryItem, "jaOrigin" | "viOrigin" | "kind">) =>
  l.kind === "pdf" || l.kind === "text"
    ? l.viOrigin
      ? ORIGIN_VI[l.viOrigin]
      : "Chưa có bản Việt"
    : [l.jaOrigin ? ORIGIN_JA[l.jaOrigin] : "Chưa có phụ đề Nhật", l.viOrigin ? ORIGIN_VI[l.viOrigin] : "chưa có bản Việt"].join(" · ");

export const percent = (l: LibraryItem) => (l.lineCount && l.progressIdx != null ? Math.round(((l.progressIdx + 1) / l.lineCount) * 100) : 0);

export function studiedWhen(iso: string | null) {
  if (!iso) return "Chưa học";
  const d = new Date(iso);
  const days = Math.round((new Date(new Date().toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000);
  if (days <= 0) return "Hôm nay";
  if (days === 1) return "Hôm qua";
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}
