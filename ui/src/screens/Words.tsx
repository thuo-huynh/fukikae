import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { api, errorText } from "../api";
import { Segmented } from "../components/Controls";
import { Empty, Failed, Loading } from "../components/State";
import { Icon } from "../Icons";
import { fmtInterval, fmtTime } from "../lib";
import { useLibrary } from "../library";
import { matches } from "../text";
import type { SavedWord } from "../types";
import { href, useToast } from "../ui";

type Filter = "all" | "due" | "bare";

/** Words taken off the list whose undo window is still open, also after leaving this screen. */
const leaving = new Set<number>();

const isDue = (w: SavedWord, now: number) => Date.parse(w.dueAt) <= now;

/** Every Saved word, from every Source. `at` is the word to show first. */
export function Words({ at }: { at?: number }) {
  const toast = useToast();
  const { home, reload: reloadLibrary } = useLibrary();
  const [words, setWords] = useState<SavedWord[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const load = useCallback(() => {
    setError(null);
    api.savedWords().then(
      (all) => setWords(all.filter((w) => !leaving.has(w.id))),
      (e) => setError(errorText(e)),
    );
  }, []);
  useEffect(load, [load]);
  useEffect(() => {
    if (at == null) return;
    setQuery("");
    setFilter("all");
  }, [at]);

  const save = useCallback(
    async (id: number, meaning: string) => {
      try {
        await api.setMeaning(id, meaning);
        setWords((all) => all && all.map((w) => (w.id === id ? { ...w, meaningVi: meaning } : w)));
        return true;
      } catch (e) {
        toast(errorText(e));
        return false;
      }
    },
    [toast],
  );
  // Off the list at once, deleted once it can no longer be taken back: until then its Card is untouched.
  const remove = useCallback(
    (word: SavedWord) => {
      leaving.add(word.id);
      setWords((all) => all && all.filter((w) => w.id !== word.id));
      const back = () => {
        leaving.delete(word.id);
        load();
      };
      toast(`Đã xoá ${word.lemma}`, back, () => {
        api.unsave(word.id).then(
          () => {
            leaving.delete(word.id);
            reloadLibrary();
          },
          (e) => {
            back();
            toast(errorText(e));
          },
        );
      });
    },
    [toast, load, reloadLibrary],
  );

  const now = useMemo(() => Date.now(), [words]);
  const fits: Record<Filter, (w: SavedWord) => boolean> = { all: () => true, due: (w) => isDue(w, now), bare: (w) => !w.meaningVi };
  const typed = useDeferredValue(query);
  const found = useMemo(() => (words ?? []).filter((w) => fits[filter](w) && matches(typed, w.lemma, w.reading, w.meaningVi)), [words, filter, typed]);
  const tab = (name: Filter, text: string) =>
    [
      name,
      <>
        {text} <span className="num">{(words ?? []).filter(fits[name]).length}</span>
      </>,
    ] as const;
  const due = home?.dueCount ?? 0;

  return (
    <main className="page">
      <div className="page-top">
        <h1>Từ đã lưu</h1>
        {due > 0 && (
          <a className="btn btn-primary" href={href({ name: "review" })}>
            <Icon name="review" />
            Ôn {due} thẻ
          </a>
        )}
      </div>
      {error ? (
        <Failed
          error={error}
          next={
            <button className="btn btn-quiet" type="button" onClick={load}>
              Thử lại
            </button>
          }
        />
      ) : !words ? (
        <Loading>Đang mở từ đã lưu</Loading>
      ) : words.length === 0 ? (
        <Empty
          icon="bookmark"
          title="Chưa lưu từ nào"
          action={
            <a className="btn btn-primary" href={href({ name: "library" })}>
              Mở thư viện
            </a>
          }
        >
          Khi học, bấm một từ trong câu rồi chọn Lưu từ. Từ đó nằm ở đây cùng câu gốc của nó.
        </Empty>
      ) : (
        <section>
          <div className="filters">
            <label className="find">
              <Icon name="search" />
              <input type="search" aria-label="Tìm từ đã lưu" placeholder="Tìm bằng kanji, kana hoặc tiếng Việt" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
            <Segmented label="Lọc từ" value={filter} options={[tab("all", "Tất cả"), tab("due", "Đến hạn ôn"), tab("bare", "Chưa ghi nghĩa")]} onChange={setFilter} />
          </div>
          {found.length > 0 ? (
            <ul className="words" aria-label="Từ đã lưu">
              {found.map((w) => (
                <WordRow key={w.id} word={w} now={now} first={w.id === at} onSave={save} onRemove={remove} />
              ))}
            </ul>
          ) : (
            <Empty
              icon="search"
              title="Không có từ nào khớp"
              action={
                <button
                  className="btn btn-quiet"
                  type="button"
                  onClick={() => {
                    setFilter("all");
                    setQuery("");
                  }}
                >
                  Hiện tất cả
                </button>
              }
            >
              Thử gõ kanji, kana hoặc nghĩa tiếng Việt khác.
            </Empty>
          )}
        </section>
      )}
    </main>
  );
}

interface RowProps {
  word: SavedWord;
  now: number;
  first: boolean;
  onSave: (id: number, meaning: string) => Promise<boolean>;
  onRemove: (w: SavedWord) => void;
}

const WordRow = memo(function WordRow({ word: w, now, first, onSave, onRemove }: RowProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const row = useRef<HTMLLIElement>(null);
  const edit = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!first) return;
    row.current?.scrollIntoView?.({ block: "center" });
    row.current?.focus({ preventScroll: true });
  }, [first]);
  const close = () => setDraft(null);
  const editing = draft != null;
  const edited = useRef(false);
  useEffect(() => {
    if (edited.current && !editing) edit.current?.focus();
    edited.current = editing;
  }, [editing]);
  const more = w.examples.length - 1;
  return (
    <li ref={row} tabIndex={-1} aria-current={first || undefined} className="word">
      <div className="word-ja" lang="ja">
        <b>{w.lemma}</b>
        {w.reading !== w.lemma && <span className="muted">{w.reading}</span>}
      </div>
      {draft == null ? (
        <p className="word-vi">{w.meaningVi || <span className="muted">Chưa ghi nghĩa</span>}</p>
      ) : (
        <form
          className="word-vi"
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.preventDefault();
            close();
          }}
          onSubmit={async (e) => {
            e.preventDefault();
            if (await onSave(w.id, draft.trim())) close();
          }}
        >
          <input className="field" aria-label={`Nghĩa của ${w.lemma}`} title="Enter để lưu, Esc để huỷ" value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />
        </form>
      )}
      <div className="word-ex">
        {w.examples.length === 0 && <span className="muted small">Bài gốc đã được xoá</span>}
        {(all ? w.examples : w.examples.slice(0, 1)).map((e) => (
          <a key={e.lineId} href={href({ name: "study", id: e.sourceId, line: e.lineId })} title="Mở lại câu này trong bài">
            <span lang="ja">{e.ja}</span>
            <small className="muted">
              <span lang="ja">{e.sourceTitle}</span>
              {e.atMs != null && `, ${fmtTime(e.atMs)}`}
            </small>
          </a>
        ))}
        {more > 0 && (
          <button className="link-btn small" type="button" aria-expanded={all} onClick={() => setAll(!all)}>
            {all ? "Thu gọn" : `Thêm ${more} câu`}
          </button>
        )}
      </div>
      <span className="word-due small">{isDue(w, now) ? <b>Đến hạn ôn</b> : <span className="muted">Ôn sau {fmtInterval(Date.parse(w.dueAt) - now)}</span>}</span>
      <div className="word-acts">
        <button className="icon-btn" type="button" ref={edit} aria-label={`Sửa nghĩa ${w.lemma}`} title="Sửa nghĩa" onClick={() => setDraft(w.meaningVi)}>
          <Icon name="edit" />
        </button>
        <button className="icon-btn" type="button" aria-label={`Xoá ${w.lemma}`} title="Xoá từ này" onClick={() => onRemove(w)}>
          <Icon name="trash" />
        </button>
      </div>
    </li>
  );
});
