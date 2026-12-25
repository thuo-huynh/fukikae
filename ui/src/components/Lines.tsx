import { memo, useEffect, useLayoutEffect, type RefObject } from "react";
import { fmtTime, isSavedWord } from "../lib";
import type { Line } from "../types";
import { JaLine } from "./JaLine";
import { lineSize } from "./Stage";

export type View = "both" | "vi" | "jp";
export const VIEWS: readonly (readonly [View, string])[] = [
  ["both", "Song ngữ"],
  ["vi", "Bản dịch"],
  ["jp", "Gốc"],
];

interface RowProps {
  line: Line;
  i: number;
  current: boolean;
  /** Not heard yet: the row says so instead of showing the text. */
  masked: boolean;
  view: View;
  doc: boolean;
  saved: Set<string>;
  onPick: (i: number) => void;
}

const Row = memo(function Row({ line: l, i, current, masked, view, doc, saved, onPick }: RowProps) {
  return (
    <li className={`line${current ? " current" : ""}`} aria-current={current ? "true" : undefined} tabIndex={0} onClick={() => onPick(i)} onKeyDown={(e) => e.key === "Enter" && onPick(i)}>
      <span className="num">{doc ? (l.page != null ? `tr.${l.page}` : i + 1) : fmtTime(l.startMs)}</span>
      {masked ? (
        <div className="line-hidden">
          <span aria-hidden="true" style={{ width: `${Math.min(95, 20 + l.ja.length * 3)}%` }} />
          <small>Chưa nghe</small>
        </div>
      ) : (
        <div>
          {view !== "vi" && (
            <p className="lj" lang="ja">
              <JaLine ja={l.ja} words={l.words} isSaved={(w) => isSavedWord(saved, w)} />
            </p>
          )}
          {view !== "jp" && <p className="lv">{l.vi?.text ?? <span className="muted">Chưa có bản Việt</span>}</p>}
        </div>
      )}
    </li>
  );
});

/** Every Line of the Source. The current one is kept in sight. */
export function LineList({
  lines,
  cur,
  hidden,
  isMasked,
  list,
  scroll,
  ...row
}: Pick<RowProps, "view" | "doc" | "saved" | "onPick"> & {
  lines: { l: Line; i: number }[];
  cur: number;
  /** Something else is in its place for now. */
  hidden: boolean;
  isMasked: (l: Line, i: number) => boolean;
  list: RefObject<HTMLOListElement | null>;
  /** Where the list was when something took its place. */
  scroll: RefObject<number>;
}) {
  useEffect(() => {
    list.current?.querySelector(".current")?.scrollIntoView({ block: "nearest" });
  }, [cur, list]);
  useLayoutEffect(() => {
    if (!hidden && list.current) list.current.scrollTop = scroll.current;
  }, [hidden, list, scroll]);
  return (
    <ol className="lines" aria-label="Các câu" ref={list} hidden={hidden}>
      {lines.map(({ l, i }) => (
        <Row key={l.id} line={l} i={i} current={i === cur} masked={isMasked(l, i)} {...row} />
      ))}
    </ol>
  );
}

/** The current Line in large type with the ones around it: focus mode and the small window. */
export function NearLines({
  label,
  lines,
  cur,
  around,
  view,
  isMasked,
  onPick,
}: {
  label: string;
  lines: Line[];
  cur: number;
  /** How many Lines before and after the current one. */
  around: [number, number];
  view: View;
  isMasked: (l: Line, i: number) => boolean;
  onPick: (i: number) => void;
}) {
  const from = Math.max(0, cur - around[0]);
  return (
    <section className="near" aria-label={label}>
      {lines.slice(from, cur + around[1] + 1).map((l, n) => {
        const i = from + n;
        const now = i === cur;
        return (
          <div key={l.id} className="near-line" aria-current={now ? "true" : undefined} style={lineSize(l.ja)} onClick={() => !now && onPick(i)}>
            {isMasked(l, i) ? (
              <p className="muted">Câu này đang ẩn</p>
            ) : (
              <>
                {view !== "vi" && (
                  <p className="near-ja" lang="ja">
                    <JaLine ja={l.ja} words={l.words} />
                  </p>
                )}
                {view !== "jp" && (
                  <p className="near-vi">
                    {l.vi?.text ?? <span className="muted">Chưa có bản Việt</span>} {l.vi?.machine && now && <span className="mt-flag">Dịch máy</span>}
                  </p>
                )}
              </>
            )}
          </div>
        );
      })}
    </section>
  );
}
