import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { api, errorText } from "../api";
import { Icon, type IconName } from "../Icons";
import { fmtTime } from "../lib";
import { KIND } from "../library";
import { useSettings } from "../settings";
import { ACTIONS, activeActions, Key, runAction, useShortcut } from "../shortcuts";
import { matches } from "../text";
import type { Found } from "../types";
import { Dialog, go, SETTINGS_TABS, type Route, type SettingsTab } from "../ui";

interface Hit {
  id: string;
  icon: IconName;
  title: ReactNode;
  /** To the right: where it is, or its key. */
  aside?: ReactNode;
  below?: ReactNode;
  run: () => void;
}
interface Group {
  name: string;
  hits: Hit[];
}

const PAGES: [string, IconName, Route][] = [
  ["Trang chủ", "home", { name: "home" }],
  ["Thư viện", "shelf", { name: "library" }],
  ["Từ đã lưu", "bookmark", { name: "words" }],
  ["Ôn tập", "review", { name: "review" }],
  ...(Object.keys(SETTINGS_TABS) as SettingsTab[]).map((tab): [string, IconName, Route] => [`Cài đặt, ${SETTINGS_TABS[tab]}`, "gear", { name: "settings", tab }]),
];
const NOTHING: Found = { sources: [], lines: [], words: [] };

export type Command = [name: string, icon: IconName, run: () => void];

/** Opens over any screen with its shortcut, also while typing somewhere else. */
export function QuickFind({ open, onOpen, onClose, commands }: { open: boolean; onOpen: () => void; onClose: () => void; commands: Command[] }) {
  useShortcut("find", open ? null : onOpen);
  if (!open) return null;
  return <FindBox onClose={onClose} commands={commands} />;
}

function FindBox({ onClose, commands }: { onClose: () => void; commands: Command[] }) {
  const { themes, theme, showTheme } = useSettings();
  const [typed, setTyped] = useState("");
  const [found, setFound] = useState<Found>(NOTHING);
  const [error, setError] = useState<string | null>(null);
  /** The typing the answer on screen belongs to. */
  const [answered, setAnswered] = useState("");
  const [at, setAt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();

  const query = typed.trim();
  useEffect(() => {
    if (!query) {
      setFound(NOTHING);
      setAnswered("");
      return;
    }
    // An answer to older typing may arrive after a newer one: only the last question counts.
    let last = true;
    api.search(query).then(
      (f) => {
        if (!last) return;
        setFound(f);
        setAnswered(query);
        setError(null);
      },
      (e) => {
        if (!last) return;
        setFound(NOTHING);
        setAnswered(query);
        setError(errorText(e));
      },
    );
    return () => {
      last = false;
    };
  }, [query]);

  const groups = useMemo(() => {
    const open = (route: Route) => () => go(route);
    const all: Group[] = [
      {
        name: "Từ đã lưu",
        hits: found.words.map((w) => ({
          id: `word-${w.id}`,
          icon: "bookmark",
          title: (
            <>
              <b lang="ja">{w.lemma}</b> <span lang="ja">{w.reading !== w.lemma && w.reading}</span>
            </>
          ),
          aside: w.meaningVi || "Chưa ghi nghĩa",
          run: open({ name: "words", id: w.id }),
        })),
      },
      {
        name: "Bài học",
        hits: found.sources.map((s) => ({ id: `source-${s.id}`, icon: KIND[s.kind].icon, title: <span lang="ja">{s.title}</span>, aside: KIND[s.kind].label, run: open({ name: "study", id: s.id }) })),
      },
      {
        name: "Câu",
        hits: found.lines.map((l) => ({
          id: `line-${l.id}`,
          icon: "text",
          title: <span lang="ja">{l.ja}</span>,
          below: (
            <>
              {l.vi && (
                <span>
                  {l.vi.text} {l.vi.machine && <span className="mt-flag">Dịch máy</span>}
                </span>
              )}
              <span className="muted">
                <span lang="ja">{l.sourceTitle}</span>
                {l.startMs != null && `, ${fmtTime(l.startMs)}`}
              </span>
            </>
          ),
          run: open({ name: "study", id: l.sourceId, line: l.id }),
        })),
      },
      { name: "Trang", hits: PAGES.filter(([name]) => matches(query, name)).map(([name, icon, route]) => ({ id: `page-${name}`, icon, title: name, run: open(route) })) },
      {
        name: "Lệnh",
        hits: [
          ...commands.filter(([name]) => matches(query, name)).map(([name, icon, run]): Hit => ({ id: `do-${name}`, icon, title: name, run })),
          ...activeActions()
            .filter((a) => a !== "find" && matches(query, ACTIONS[a][0]))
            .map((a): Hit => ({ id: `do-${a}`, icon: "key", title: ACTIONS[a][0], aside: <Key of={a} />, run: () => runAction(a) })),
        ],
      },
      {
        name: "Theme",
        hits: query
          ? themes
              .filter((t) => matches(query, t.name, "theme", t.kind === "dark" ? "tối" : "sáng"))
              .map((t) => ({ id: `theme-${t.id}`, icon: "palette", title: t.name, aside: t.id === theme.id ? "Đang dùng" : t.kind === "dark" ? "Tối" : "Sáng", run: () => showTheme(t) }))
          : [],
      },
    ];
    return all.filter((g) => g.hits.length > 0);
  }, [found, query, commands, themes, theme, showTheme]);

  const hits = groups.flatMap((g) => g.hits);
  const now = Math.min(at, hits.length - 1);
  useEffect(() => setAt(0), [query, answered]);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView?.({ block: "nearest" });
  }, [now, groups]);

  const pick = (h: Hit) => {
    onClose();
    // After this box is gone and the focus is back where it was.
    setTimeout(h.run);
  };

  return (
    <Dialog title="Tìm nhanh" className="quick" onClose={onClose}>
      <div className="quick-box">
        <Icon name="search" />
        <input
          data-autofocus
          role="combobox"
          aria-expanded={hits.length > 0}
          aria-controls={`${id}-list`}
          aria-activedescendant={hits[now] && `${id}-${hits[now].id}`}
          aria-label="Tìm bài, câu, từ đã lưu, trang, lệnh hoặc theme"
          placeholder="Tìm bài, câu, từ đã lưu, trang, lệnh, theme"
          autoComplete="off"
          spellCheck={false}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          onKeyDown={(e) => {
            // The input method uses these keys to choose kanji.
            if (e.nativeEvent.isComposing || hits.length === 0) return;
            if (e.key === "ArrowDown") setAt((now + 1) % hits.length);
            else if (e.key === "ArrowUp") setAt((now - 1 + hits.length) % hits.length);
            else if (e.key === "Enter") pick(hits[now]);
            else return;
            e.preventDefault();
          }}
        />
        <button className="icon-btn sm" type="button" aria-label="Đóng" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      <div className="quick-list" id={`${id}-list`} role="listbox" aria-label="Kết quả" ref={list}>
        {groups.map((g) => (
          <div key={g.name} role="group" aria-label={g.name}>
            <p className="cap" aria-hidden="true">
              {g.name}
            </p>
            {g.hits.map((h) => (
              <div key={h.id} id={`${id}-${h.id}`} role="option" aria-selected={h === hits[now]} className="find-hit" onMouseMove={() => setAt(hits.indexOf(h))} onClick={() => pick(h)}>
                <Icon name={h.icon} />
                <span className="hit-text">
                  <span>{h.title}</span>
                  {h.below && <span className="hit-below small">{h.below}</span>}
                </span>
                {h.aside && <span className="hit-aside small">{h.aside}</span>}
              </div>
            ))}
          </div>
        ))}
      </div>
      {error && (
        <p className="field-err small" role="alert">
          {error}
        </p>
      )}
      {!error && query && answered === query && hits.length === 0 && (
        <p className="muted" role="status">
          Không thấy gì khớp. Thử gõ kanji, kana, romaji hoặc tiếng Việt.
        </p>
      )}
      <p className="quick-help muted small">↑ ↓ để chọn, Enter để mở, Esc để đóng</p>
    </Dialog>
  );
}
