import { useEffect, useState, type CSSProperties } from "react";
import { api, errorText } from "../api";
import { Icon } from "../Icons";
import type { Line, Word } from "../types";
import { useToast } from "../ui";
import { PUNCT, ROLE_NAME, Ruby } from "./JaLine";

/** Longer Lines are drawn smaller, so that the video keeps its place. */
const size = (ja: string) => (ja.length <= 14 ? 46 : ja.length <= 24 ? 38 : ja.length <= 40 ? 31 : 26);
export const lineSize = (ja: string) => ({ "--fs": `${size(ja)}px` }) as CSSProperties;

/** The current Line, Word by Word, with the Grammar role written under each one. */
export function StageLine({ line, roles, isSaved, active, onWord }: { line: Pick<Line, "ja" | "words">; roles: boolean; isSaved: (w: Word) => boolean; active?: number | null; onWord?: (i: number, el: HTMLElement) => void }) {
  // Punctuation stays with the Word before it when the Line wraps.
  const groups: number[][] = [];
  line.words.forEach((w, i) => (PUNCT.test(w.surface) && groups.length ? groups.at(-1)!.push(i) : groups.push([i])));
  const draw = (i: number) => {
    const w = line.words[i];
    const cls = ["sw", w.role, w.uncertain && "unsure", isSaved(w) && "kept", active === i && "active"].filter(Boolean).join(" ");
    const inside = (
      <>
        <span className="sw-text">
          <Ruby w={w} />
        </span>
        {roles && (
          <>
            <i aria-hidden="true" />
            <small lang="vi" title={w.uncertain ? "App chưa chắc về vai trò này" : undefined}>
              {w.role && ROLE_NAME[w.role] + (w.uncertain ? "?" : "")}
            </small>
          </>
        )}
      </>
    );
    return PUNCT.test(w.surface) || w.role === "particle" || !onWord ? (
      <span key={i} className={cls}>
        {inside}
      </span>
    ) : (
      <button key={i} type="button" className={cls} aria-pressed={active === i} onClick={(e) => onWord(i, e.currentTarget)}>
        {inside}
      </button>
    );
  };
  return (
    <div className="stage-line" lang="ja" style={lineSize(line.ja)}>
      {groups.length === 0 && line.ja}
      {groups.map((g) => (
        <span key={g[0]} className="sw-group">
          {g.map(draw)}
        </span>
      ))}
    </div>
  );
}

/** The Vietnamese of a Line. Machine translation always says so (ADR 0001). */
export function Translation({ line, onChanged }: { line: Line; onChanged: (vi: Line["vi"]) => void }) {
  const toast = useToast();
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => setDraft(null), [line.id]);

  if (draft != null)
    return (
      <form
        className="vi-edit"
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.preventDefault();
          setDraft(null);
        }}
        onSubmit={async (e) => {
          e.preventDefault();
          const text = draft.trim();
          try {
            await api.setTranslation(line.id, text);
            onChanged(text ? { text, machine: false } : line.vi);
            setDraft(null);
            toast("Đã lưu bản dịch của bạn");
          } catch (err) {
            toast(errorText(err));
          }
        }}
      >
        <input className="field" aria-label="Bản dịch của bạn" value={draft} onChange={(e) => setDraft(e.target.value)} autoFocus />
        <button className="btn btn-primary sm" type="submit">
          Lưu
        </button>
        <button className="btn btn-quiet sm" type="button" onClick={() => setDraft(null)}>
          Huỷ
        </button>
      </form>
    );
  return (
    <div className="vi-line">
      <p>{line.vi ? line.vi.text : <span className="muted">Chưa có bản Việt cho câu này.</span>}</p>
      {line.vi?.machine && <span className="mt-flag">Dịch máy</span>}
      <button className="icon-btn sm" type="button" aria-label="Sửa bản dịch" title="Sửa bản dịch" onClick={() => setDraft(line.vi?.text ?? "")}>
        <Icon name="edit" />
      </button>
    </div>
  );
}
