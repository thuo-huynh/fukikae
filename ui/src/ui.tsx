// Shared bits: toast with optional undo, confirm dialog, settings context, hash routes.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Settings } from "./types";

// ---------- routes ----------

export type Route = { name: "home" } | { name: "study"; id: number; line?: number } | { name: "review" } | { name: "settings" };

export function parseRoute(hash: string): Route {
  const [, name, id, line] = hash.replace(/^#/, "").split("/");
  if (name === "study" && Number(id) > 0) return { name: "study", id: Number(id), line: Number(line) > 0 ? Number(line) : undefined };
  if (name === "review" || name === "settings") return { name };
  return { name: "home" };
}

export const href = (r: Route) => (r.name === "study" ? `#/study/${r.id}${r.line ? `/${r.line}` : ""}` : `#/${r.name}`);
export const go = (r: Route) => {
  location.hash = href(r);
};

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(location.hash));
  useEffect(() => {
    const on = () => setRoute(parseRoute(location.hash));
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

// ---------- toast ----------

type ToastMsg = { text: string; undo?: () => void; id: number };
const ToastCtx = createContext<(text: string, undo?: () => void) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback((text: string, undo?: () => void) => {
    window.clearTimeout(timer.current);
    setMsg({ text, undo, id: Date.now() });
    timer.current = window.setTimeout(() => setMsg(null), undo ? 5000 : 2200);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && (
        <div className="toast" role="status" key={msg.id}>
          {msg.text}
          {msg.undo && (
            <button
              type="button"
              className="toast-undo"
              onClick={() => {
                msg.undo!();
                setMsg(null);
              }}
            >
              Hoàn tác
            </button>
          )}
        </div>
      )}
    </ToastCtx.Provider>
  );
}

// ---------- confirm ----------

export function Confirm(props: { title: string; body: string; yes: string; no: string; onYes: () => void; onNo: () => void }) {
  const yes = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    yes.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && props.onNo();
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("keydown", key);
      prev?.focus();
    };
  }, [props]);
  return (
    <>
      <div className="scrim" onClick={props.onNo} />
      <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dlg-h">
        <h2 id="dlg-h">{props.title}</h2>
        <p className="muted">{props.body}</p>
        <div className="dlg-actions">
          <button className="btn btn-quiet" type="button" onClick={props.onNo}>
            {props.no}
          </button>
          <button className="btn btn-danger" type="button" ref={yes} onClick={props.onYes}>
            {props.yes}
          </button>
        </div>
      </div>
    </>
  );
}

// ---------- settings ----------

export const DEFAULT_SETTINGS: Settings = { theme: "light", ja_size: "l", default_furigana: "on", default_roles: "on" };
export const SettingsCtx = createContext<{ settings: Settings; set: (k: keyof Settings, v: string) => void }>({ settings: DEFAULT_SETTINGS, set: () => {} });
export const useSettings = () => useContext(SettingsCtx);

export function applyTheme(theme: string) {
  const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

/** Plain-text keyboard shortcuts must not fire while typing. */
export const typing = (e: KeyboardEvent) =>
  e.target instanceof HTMLElement && (e.target.matches("input, textarea, select") || e.target.isContentEditable);

/** Tells the Study screen to reload after subtitles were added to its Source. */
export const RELOAD_EVENT = "fukikae:reload";
