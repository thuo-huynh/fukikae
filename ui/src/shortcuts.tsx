// Every keyboard shortcut of the app goes through this one table. A new action is one line here
// and one `useShortcut` where it happens.
import { Fragment, useEffect, useRef } from "react";
import { useSettings } from "./settings";
import { typing } from "./ui";

export const ACTIONS = {
  play: ["Phát, dừng", "Space"],
  prev: ["Câu trước", "A"],
  next: ["Câu sau", "D"],
  replay: ["Nghe lại câu", "R"],
  furigana: ["Bật tắt furigana", "F"],
  view: ["Đổi kiểu phụ đề", "V"],
  record: ["Ghi âm khi Shadowing", "S"],
  focus: ["Chế độ tập trung", "N"],
  mini: ["Cửa sổ nhỏ", "Ctrl+M"],
  find: ["Tìm nhanh", "Ctrl+K"],
  sidebar: ["Thu gọn thanh bên", "Ctrl+B"],
  bigger: ["Phóng to giao diện", "Ctrl+="],
  smaller: ["Thu nhỏ giao diện", "Ctrl+-"],
} as const satisfies Record<string, readonly [string, string]>;
export type Action = keyof typeof ACTIONS;
export type Keymap = Record<Action, string>;

/** Actions that also run while the learner is typing. */
const WHILE_TYPING: readonly string[] = ["find"];
/** Keys that cannot be given to an action, and why. */
const FIXED: Record<string, string> = {
  1: "chấm thẻ khi ôn tập",
  2: "chấm thẻ khi ôn tập",
  3: "chấm thẻ khi ôn tập",
  4: "chấm thẻ khi ôn tập",
  Tab: "đi tới nút kế tiếp",
  Enter: "bấm nút đang chọn",
};

const names = Object.keys(ACTIONS) as Action[];

/** The learner's keys over the defaults. Anything that is not a known action is ignored. */
export function keymap(stored: string): Keymap {
  let own: Record<string, unknown> = {};
  try {
    own = JSON.parse(stored) ?? {};
  } catch {}
  return Object.fromEntries(names.map((a) => [a, typeof own[a] === "string" && own[a] ? own[a] : ACTIONS[a][1]])) as Keymap;
}

type Press = Pick<KeyboardEvent, "key" | "code" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">;

/** A key press as it is stored and shown: "D", "Ctrl+K", "Shift+ArrowLeft". Null while only a modifier is down. */
export function combo(e: Press): string | null {
  if (["Control", "Shift", "Alt", "Meta", "CapsLock", "Dead"].includes(e.key)) return null;
  // A Japanese or Vietnamese input method hides the letter; the key itself is still known.
  const hidden = e.key === "Process" || e.key === "Unidentified" || (e.key.length === 1 && e.key.charCodeAt(0) > 127);
  const typed = hidden ? e.code.replace(/^(Key|Digit)/, "") : e.key;
  const key = typed === " " ? "Space" : typed.length === 1 ? typed.toUpperCase() : typed;
  return [(e.ctrlKey || e.metaKey) && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", key].filter(Boolean).join("+");
}

/** What is wrong with giving `key` to `action`, or null. */
export function clash(keys: Keymap, action: Action, key: string): string | null {
  if (key in FIXED) return `Phím ${key} cố định, dùng để ${FIXED[key]}.`;
  const other = names.find((a) => a !== action && keys[a] === key);
  return other ? `Phím ${shown(key).join(" ")} đang dùng cho “${ACTIONS[other][0]}”.` : null;
}

const SHOWN: Record<string, string> = { ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", Escape: "Esc" };
/** The caps to draw for a stored key. */
export const shown = (key: string) => key.split(/\+(?!$)/).map((k) => SHOWN[k] ?? k);

export const useKeymap = () => keymap(useSettings().settings.shortcuts);

/** The key of an action, on the button that does the same. */
export function Key({ of }: { of: Action }) {
  const caps = shown(useKeymap()[of]);
  return (
    <kbd>
      {caps.map((c, i) => (
        <Fragment key={i}>
          {i > 0 && " "}
          {c}
        </Fragment>
      ))}
    </kbd>
  );
}

const handlers = new Map<Action, (() => void)[]>();

/** Runs `f` when the learner presses the key of this action. Null: the action has nothing to do now. */
export function useShortcut(action: Action, f: (() => void) | null) {
  const latest = useRef(f);
  latest.current = f;
  const active = f !== null;
  useEffect(() => {
    if (!active) return;
    const run = () => latest.current?.();
    handlers.set(action, [...(handlers.get(action) ?? []), run]);
    return () => void handlers.set(action, handlers.get(action)!.filter((h) => h !== run));
  }, [action, active]);
}

/** What can be done right now, and doing it without its key. */
export const activeActions = () => names.filter((a) => handlers.get(a)?.length);
export const runAction = (action: Action) => handlers.get(action)?.at(-1)?.();

/** The one listener. Rendered once, by the app shell. */
export function ShortcutListener() {
  const keys = useRef<Keymap>(null!);
  keys.current = useKeymap();
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      const key = combo(e);
      const action = key && names.find((a) => keys.current[a] === key);
      if (!action || (typing(e) && !WHILE_TYPING.includes(action))) return;
      // Space on a button presses that button, unless that would change nothing; a dialog keeps the keyboard to itself.
      if (key === "Space" && e.target instanceof Element && e.target.closest("button, a, summary, [role=option]") && !e.target.closest('[aria-selected="true"], [aria-checked="true"][role="radio"]')) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const run = handlers.get(action)?.at(-1);
      if (!run) return;
      e.preventDefault();
      run();
    };
    window.addEventListener("keydown", press);
    return () => window.removeEventListener("keydown", press);
  }, []);
  return null;
}
