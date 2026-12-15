import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, errorText } from "../api";
import { Icon } from "../Icons";
import type { Lookup, Word } from "../types";
import { say } from "../voice";

/** Lookup for one Word in a Line: dictionary entry, Hán Việt, the learner's meaning, Save, Reading correction. */
export function Popup(props: {
  word: Word;
  anchor: HTMLElement;
  onClose: () => void;
  onSave: (lemma: string, reading: string, meaning: string) => Promise<void>;
  onCorrectReading: (reading: string) => Promise<void>;
}) {
  const { word } = props;
  const [lemma, setLemma] = useState(word.lemma);
  const [look, setLook] = useState<Lookup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [voice, setVoice] = useState<string | null>(null);
  const [meaning, setMeaning] = useState("");
  const [editLemma, setEditLemma] = useState(false);
  const [editReading, setEditReading] = useState(false);
  const [reading, setReading] = useState(word.reading);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    api.lookup(lemma, word.lemmaReading).then(
      (l) => {
        if (!live) return;
        setLook(l);
        setMeaning(l.saved?.meaningVi ?? "");
      },
      (e) => live && setError(errorText(e)),
    );
    return () => {
      live = false;
    };
  }, [lemma, word.lemmaReading]);

  // Above the word if it fits, else below; kept inside the window.
  useLayoutEffect(() => {
    const place = () => {
      const el = box.current;
      if (!el) return;
      const r = props.anchor.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const left = Math.max(12, Math.min(vw - el.offsetWidth - 12, r.left + r.width / 2 - el.offsetWidth / 2));
      let top = r.top - el.offsetHeight - 10;
      if (top < 12) top = r.bottom + 10;
      el.style.left = `${left}px`;
      el.style.top = `${top}px`;
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [props.anchor, look, editLemma, editReading]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && props.onClose();
    const click = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!box.current?.contains(t) && !props.anchor.contains(t)) props.onClose();
    };
    window.addEventListener("keydown", key);
    window.addEventListener("mousedown", click);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("mousedown", click);
    };
  }, [props]);

  const entry = look?.entries[0];
  const pos = entry?.senses[0]?.pos[0];
  const glosses = entry?.senses.slice(0, 3).map((s) => s.glosses.join("; ")).join(" · ");
  const save = async () => {
    setBusy(true);
    try {
      await props.onSave(lemma.trim() || word.lemma, word.lemmaReading, meaning);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="popup" ref={box} role="dialog" aria-label={`Tra từ ${lemma}`}>
      <div className="pop-head">
        {editLemma ? (
          <form
            className="pop-lemma-edit"
            onSubmit={(e) => {
              e.preventDefault();
              setEditLemma(false);
            }}
          >
            <label className="sr-only" htmlFor="pop-lemma">
              Dạng từ điển
            </label>
            <input id="pop-lemma" className="field sm" lang="ja" value={lemma} onChange={(e) => setLemma(e.target.value)} autoFocus />
            <button className="btn btn-quiet sm" type="submit">
              Xong
            </button>
          </form>
        ) : (
          <span className="pop-word" lang="ja">
            {lemma}
          </span>
        )}
        <span className="pop-read" lang="ja">
          {word.lemmaReading}
        </span>
        <span className="pop-roma">{look?.romaji}</span>
        <button
          className="icon-btn sm"
          type="button"
          aria-label="Nghe từ này"
          title={voice ?? "Đọc bằng giọng offline"}
          onClick={() => say(word.lemmaReading || lemma).then(setVoice, (e) => setError(errorText(e)))}
        >
          <Icon name="speaker" className="" />
        </button>
        <button className="icon-btn sm" type="button" aria-label="Đóng" onClick={props.onClose}>
          <Icon name="close" className="" />
        </button>
      </div>
      {word.surface !== lemma && (
        <p className="pop-form muted small">
          Trong câu: <span lang="ja">{word.surface}</span>
          {!editLemma && (
            <button className="link-btn" type="button" onClick={() => setEditLemma(true)}>
              Sửa dạng từ điển
            </button>
          )}
        </p>
      )}
      <div className="pop-tags">
        {look?.hanViet.map((h) => (
          <span className="hv" key={h.kanji}>
            <b lang="ja">{h.kanji}</b>
            {h.readings.join(", ")}
          </span>
        ))}
        {pos && <span className="tag">{pos}</span>}
      </div>
      {error ? (
        <p className="pop-en">{error}</p>
      ) : look && !entry ? (
        <p className="pop-en muted">{look.hasDictionary ? "Không có trong từ điển. Bạn vẫn lưu được với nghĩa tự ghi." : "Chưa có từ điển trên máy."}</p>
      ) : (
        <p className="pop-en">{glosses ? `${glosses} · JMdict` : "…"}</p>
      )}
      {voice && <p className="muted small voice-credit">Giọng đọc {voice}</p>}
      <label className="pop-vi-label" htmlFor="pop-vi">
        Nghĩa tiếng Việt của bạn
      </label>
      <input
        className="pop-vi"
        id="pop-vi"
        placeholder="Tự ghi nghĩa khi lưu từ"
        value={meaning}
        onChange={(e) => setMeaning(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter") save();
        }}
      />
      {editReading ? (
        <form
          className="pop-reading-edit"
          onSubmit={async (e) => {
            e.preventDefault();
            await props.onCorrectReading(reading);
            setEditReading(false);
          }}
        >
          <label className="small" htmlFor="pop-reading">
            Cách đọc của <span lang="ja">{word.surface}</span> trong câu này
          </label>
          <span className="pop-reading-row">
            <input id="pop-reading" className="field sm" lang="ja" value={reading} onChange={(e) => setReading(e.target.value)} autoFocus />
            <button className="btn btn-primary sm" type="submit">
              Lưu
            </button>
          </span>
        </form>
      ) : (
        <p className="pop-src">
          Từ điển JMdict · Hán Việt từ Unihan
          <button className="link-btn" type="button" onClick={() => setEditReading(true)}>
            Sửa cách đọc
          </button>
        </p>
      )}
      <div className="pop-actions">
        <button className="btn btn-primary" type="button" onClick={save} disabled={busy || !look}>
          {look?.saved ? "Lưu thêm câu này" : "Lưu từ"}
        </button>
      </div>
    </div>
  );
}
