import { useEffect, useRef, useState, type Ref } from "react";
import { api, errorText } from "../api";
import { Icon } from "../Icons";
import type { Lookup as Found, Word } from "../types";
import { useToast } from "../ui";
import { ModelOffer, useModelReady } from "./Jobs";
import { Meanings, withMeaning } from "./Meanings";
import { useVoice } from "./Voice";

/** Each one may fail with the error Rust sent; the Lookup says it. */
export interface LookupActions {
  onSave: (lemma: string, reading: string, meaning: string) => Promise<void>;
  onCorrectReading: (reading: string) => Promise<void>;
  onMeaning: (id: number, meaning: string) => Promise<void>;
  /** Absent where a word cannot be taken off. */
  onUnsave?: (id: number) => void;
}

/** What the app knows about one Word of a Line, and what the learner can do with it. */
export function Lookup({ word, focusOn, onSave, onCorrectReading, onMeaning, onUnsave }: LookupActions & { word: Word; focusOn?: Ref<HTMLElement> }) {
  const [lemma, setLemma] = useState(word.lemma);
  const [found, setFound] = useState<Found | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [meaning, setMeaning] = useState("");
  const [editing, setEditing] = useState<"lemma" | "reading" | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const voice = useVoice();
  const toast = useToast();
  // A dictionary that arrives while the Lookup is open is asked at once.
  const dictionaryReady = useModelReady("dictionary");

  useEffect(() => {
    let live = true;
    setError(null);
    api.lookup(lemma, word.lemmaReading).then(
      (l) => {
        if (!live) return;
        setFound(l);
        setMeaning(l.saved?.meaningVi ?? "");
      },
      (e) => live && setError(errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [lemma, word.lemmaReading, dictionaryReady]);

  const entry = found?.entries[0];
  const saved = found?.saved ?? null;
  const run = (work: () => Promise<void>) => {
    setBusy(true);
    work()
      .catch((e) => toast(errorText(e)))
      .finally(() => setBusy(false));
  };
  const save = () => run(() => onSave(lemma.trim() || word.lemma, word.lemmaReading, meaning));
  const newMeaning = saved && meaning.trim() !== saved.meaningVi;
  const edit = (what: "lemma" | "reading", now: string) => {
    setDraft(now);
    setEditing(what);
  };

  return (
    <section className="lookup" aria-label={`Tra từ ${lemma}`} tabIndex={-1} ref={focusOn}>
      <header>
        <div className="lookup-word">
          <b lang="ja">{lemma}</b>
          <span lang="ja">{word.lemmaReading}</span>
          <span className="muted">{found?.romaji}</span>
        </div>
        <button className="icon-btn" type="button" aria-label="Nghe từ này" title={voice.credit ?? "Đọc bằng giọng offline"} onClick={() => voice.speak(word.lemmaReading || lemma)}>
          <Icon name="speaker" />
        </button>
      </header>
      {word.surface !== lemma && (
        <p className="muted small">
          Trong câu: <span lang="ja">{word.surface}</span>
        </p>
      )}
      {voice.note}
      {error ? (
        <p className="field-err" role="alert">
          {error}
        </p>
      ) : (
        <dl className="facts">
          {found && found.hanViet.length > 0 && (
            <>
              <dt>Hán Việt</dt>
              <dd className="hanviet">
                {found.hanViet.map((h) => (
                  <span key={h.kanji}>
                    <span lang="ja">{h.kanji}</span> <b>{h.readings.join(", ")}</b>
                  </span>
                ))}
              </dd>
            </>
          )}
          {entry?.senses[0]?.pos[0] && (
            <>
              <dt>Từ loại</dt>
              <dd>{entry.senses[0].pos.slice(0, 2).join(", ")}</dd>
            </>
          )}
          <dt>Nghĩa</dt>
          <dd>
            {!found ? (
              <span className="muted">Đang tra…</span>
            ) : entry ? (
              <Meanings entry={entry} onPick={(m) => setMeaning((now) => withMeaning(now, m))} />
            ) : (
              <span className="muted">{found.hasDictionary ? "Không có trong từ điển. Bạn vẫn lưu được với nghĩa tự ghi." : "Từ điển chưa tải xong. Bạn vẫn lưu được với nghĩa tự ghi."}</span>
            )}
          </dd>
        </dl>
      )}
      {found && !found.hasDictionary && <ModelOffer id="dictionary" what="từ điển để hiện nghĩa" />}
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (!found || busy) return;
          if (newMeaning) 
            run(async () => {
              await onMeaning(saved.id, meaning.trim());
              setFound({ ...found, saved: { ...saved, meaningVi: meaning.trim() } });
            });
          else save();
        }}
      >
        <label className="stack-label">
          Nghĩa của bạn
          <input className="field" placeholder="Tự ghi, hoặc bấm một nghĩa ở trên" value={meaning} onChange={(e) => setMeaning(e.target.value)} />
        </label>
        <div className="acts">
          {newMeaning ? (
            <button className="btn btn-primary" type="submit" disabled={busy}>
              Lưu nghĩa mới
            </button>
          ) : (
            <button className="btn btn-primary" type="submit" disabled={busy || (!found && !error)}>
              <Icon name="bookmark" />
              {saved ? "Lưu thêm câu này" : "Lưu từ"}
            </button>
          )}
          {saved && onUnsave && (
            <button className="btn btn-quiet" type="button" onClick={() => onUnsave(saved.id)}>
              Bỏ lưu
            </button>
          )}
        </div>
      </form>
      {editing ? (
        <form
          className="stack"
          onKeyDown={(e) => {
            if (e.key !== "Escape") return;
            e.preventDefault();
            e.stopPropagation();
            setEditing(null);
          }}
          onSubmit={(e) => {
            e.preventDefault();
            setEditing(null);
            if (editing === "lemma") setLemma(draft.trim() || word.lemma);
            else run(() => onCorrectReading(draft));
          }}
        >
          <label className="stack-label">
            <span>
              {editing === "lemma" ? "Dạng từ điển của" : "Cách đọc của"} <span lang="ja">{word.surface}</span>
              {editing === "reading" && " trong câu này"}
            </span>
            <input className="field" lang="ja" value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />
          </label>
          <div className="acts">
            <button className="btn btn-primary sm" type="submit">
              Xong
            </button>
            <button className="btn btn-quiet sm" type="button" onClick={() => setEditing(null)}>
              Huỷ
            </button>
          </div>
        </form>
      ) : (
        <p className="lookup-fix">
          <button className="link-btn" type="button" onClick={() => edit("reading", word.reading)}>
            Sửa cách đọc
          </button>
          <button className="link-btn" type="button" onClick={() => edit("lemma", lemma)}>
            Sửa dạng từ điển
          </button>
        </p>
      )}
    </section>
  );
}

/** Lookup in the right column of the Study screen, in place of the list of Lines. */
export function LookupColumn({ word, onClose, ...actions }: LookupActions & { word: Word; onClose: () => void }) {
  const box = useRef<HTMLElement>(null);
  useEffect(() => box.current?.focus(), [word]);
  return (
    <div className="lookup-column">
      <button className="more" type="button" onClick={onClose}>
        <Icon name="back" />
        Quay lại danh sách
      </button>
      <Lookup key={`${word.lemma}|${word.surface}`} word={word} focusOn={box} {...actions} />
    </div>
  );
}
