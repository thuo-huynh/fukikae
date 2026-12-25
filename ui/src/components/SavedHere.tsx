import { useState } from "react";
import { api, errorText } from "../api";
import { Icon } from "../Icons";
import { fmtTime } from "../lib";
import type { SavedWord } from "../types";
import { useToast } from "../ui";

/** The Saved words with an Example in this Source. */
export function SavedHere({ words, sourceId, onSeek, onUnsave, onChanged }: { words: SavedWord[]; sourceId: number; onSeek: (lineId: number) => void; onUnsave: (w: SavedWord) => void; onChanged: (w: SavedWord) => void }) {
  const toast = useToast();
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null);
  if (words.length === 0) return <p className="nothing">Chưa lưu từ nào trong bài này. Bấm một từ trong câu rồi chọn Lưu từ.</p>;
  return (
    <ul className="saved-here">
      {words.map((w) => {
        const ex = w.examples.find((e) => e.sourceId === sourceId);
        return (
          <li key={w.id}>
            <div className="saved-word">
              <b lang="ja">{w.lemma}</b>
              <span className="muted" lang="ja">
                {w.reading}
              </span>
              {ex && (
                <button className="link-btn num" type="button" title="Mở lại câu gốc" onClick={() => onSeek(ex.lineId)}>
                  {ex.atMs != null ? fmtTime(ex.atMs) : "câu gốc"}
                </button>
              )}
            </div>
            {editing?.id === w.id ? (
              <form
                className="vi-edit"
                onKeyDown={(e) => {
                  if (e.key !== "Escape") return;
                  e.preventDefault();
                  setEditing(null);
                }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api.setMeaning(w.id, editing.text);
                    onChanged({ ...w, meaningVi: editing.text.trim() });
                    setEditing(null);
                    toast("Đã lưu nghĩa mới");
                  } catch (err) {
                    toast(errorText(err));
                  }
                }}
              >
                <input className="field" aria-label={`Nghĩa của ${w.lemma}`} value={editing.text} onChange={(e) => setEditing({ id: w.id, text: e.target.value })} autoFocus />
                <button className="btn btn-primary sm" type="submit">
                  Lưu
                </button>
              </form>
            ) : (
              <div className="saved-meaning">
                <span>{w.meaningVi || <span className="muted">Chưa ghi nghĩa</span>}</span>
                <button className="icon-btn sm" type="button" aria-label={`Sửa nghĩa ${w.lemma}`} onClick={() => setEditing({ id: w.id, text: w.meaningVi })}>
                  <Icon name="edit" />
                </button>
                <button className="icon-btn sm" type="button" aria-label={`Bỏ lưu ${w.lemma}`} onClick={() => onUnsave(w)}>
                  <Icon name="trash" />
                </button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
