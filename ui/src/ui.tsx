// Shared bits: toast with optional undo, confirm dialog, settings context, hash routes.
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from "react";

// ---------- routes ----------

/** The Settings tabs, in order. The key is also the address: #/settings/look. */
export const SETTINGS_TABS = {
  look: "Giao diện",
  subtitles: "Phụ đề",
  learning: "Học và ôn",
  models: "Từ điển và mô hình",
  keys: "Phím tắt",
  data: "Dữ liệu",
} as const;
export type SettingsTab = keyof typeof SETTINGS_TABS;

export type Route = { name: "home" } | { name: "library" } | { name: "study"; id: number; line?: number } | { name: "review" } | { name: "settings"; tab: SettingsTab };

export function parseRoute(hash: string): Route {
  const [, name, id, line] = hash.replace(/^#/, "").split("/");
  if (name === "study" && Number(id) > 0) return { name: "study", id: Number(id), line: Number(line) > 0 ? Number(line) : undefined };
  if (name === "review" || name === "library") return { name };
  if (name === "settings") return { name, tab: id in SETTINGS_TABS ? (id as SettingsTab) : "look" };
  return { name: "home" };
}

export const href = (r: Route) =>
  r.name === "study" ? `#/study/${r.id}${r.line ? `/${r.line}` : ""}` : r.name === "settings" ? `#/settings/${r.tab}` : `#/${r.name}`;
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

// ---------- dialogs ----------

/** A window over the page: Esc or a click outside closes it, Tab stays inside, and the focus
 *  returns to where it was. Give the first thing to use `autoFocus`. */
export function Dialog({ title, role = "dialog", className = "", onClose, children }: { title: string; role?: "dialog" | "alertdialog"; className?: string; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const inside = () => [...box.current!.querySelectorAll<HTMLElement>("button, input, textarea, select, a[href]")].filter((e) => !e.hasAttribute("disabled"));
    (box.current!.querySelector<HTMLElement>("[data-autofocus]") ?? inside()[0])?.focus();
    const trap = (e: KeyboardEvent) => {
      if (e.key !== "Tab") return;
      const all = inside();
      const [first, last] = [all[0], all[all.length - 1]];
      const out = !box.current!.contains(document.activeElement);
      if (e.shiftKey ? out || document.activeElement === first : out || document.activeElement === last) {
        e.preventDefault();
        (e.shiftKey ? last : first)?.focus();
      }
    };
    window.addEventListener("keydown", trap);
    return () => {
      window.removeEventListener("keydown", trap);
      before?.focus();
    };
  }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <>
      <div className="scrim" onClick={onClose} />
      <div className={`dialog ${className}`} role={role} aria-modal="true" aria-labelledby={id} ref={box}>
        <h2 id={id}>{title}</h2>
        {children}
      </div>
    </>
  );
}

export function Confirm(props: { title: string; body: string; yes: string; no: string; onYes: () => void; onNo: () => void }) {
  return (
    <Dialog title={props.title} role="alertdialog" onClose={props.onNo}>
      <p className="muted">{props.body}</p>
      <div className="dlg-actions">
        <button className="btn btn-quiet" type="button" onClick={props.onNo}>
          {props.no}
        </button>
        <button className="btn btn-danger" type="button" data-autofocus onClick={props.onYes}>
          {props.yes}
        </button>
      </div>
    </Dialog>
  );
}

/** Plain-text keyboard shortcuts must not fire while typing. */
export const typing = (e: KeyboardEvent) =>
  e.target instanceof HTMLElement && (e.target.matches("input, textarea, select") || e.target.isContentEditable);

/** Tells the Study screen to reload after subtitles were added to its Source. */
export const RELOAD_EVENT = "fukikae:reload";
