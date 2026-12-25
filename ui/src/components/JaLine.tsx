import type { Word } from "../types";

export const ROLE_NAME: Record<string, string> = { subject: "chủ ngữ", verb: "động từ", setPhrase: "cụm cố định", particle: "trợ từ" };
export const PUNCT = /^[\p{P}\p{S}\s]+$/u;

export function Ruby({ w }: { w: Word }) {
  return (
    <>
      {w.ruby.map((r, i) =>
        r.reading ? (
          <ruby key={i}>
            {r.text}
            <rt>{r.reading}</rt>
          </ruby>
        ) : (
          <span key={i}>{r.text}</span>
        ),
      )}
    </>
  );
}

const wordClass = (w: Word, kept: boolean, hit = false) => ["w", w.role, w.uncertain && "unsure", kept && "kept", hit && "hit"].filter(Boolean).join(" ");

function wordTitle(w: Word, saved: boolean) {
  const role = w.role ? ROLE_NAME[w.role] + (w.uncertain ? ", app chưa chắc" : "") : "";
  return [saved ? "đã lưu" : "", role].filter(Boolean).join(" · ") || undefined;
}

/**
 * A Japanese Line as Words. Clickable Words open a Lookup; particles and punctuation stay plain.
 * `highlight` marks one dictionary form (the reviewed word).
 */
export function JaLine(props: {
  words: Word[];
  /** Shown as it is while the app cannot split it into Words. */
  ja: string;
  isSaved?: (w: Word) => boolean;
  onWord?: (idx: number, el: HTMLElement) => void;
  activeIdx?: number | null;
  highlight?: { lemma: string; reading: string };
}) {
  if (props.words.length === 0) return <>{props.ja}</>;
  return (
    <>
      {props.words.map((w, i) => {
        const saved = props.isSaved?.(w) ?? false;
        const hit = props.highlight && w.lemma === props.highlight.lemma && w.lemmaReading === props.highlight.reading;
        const cls = wordClass(w, saved, hit);
        if (!props.onWord || w.role === "particle" || PUNCT.test(w.surface)) {
          return (
            <span key={i} className={cls} title={wordTitle(w, saved)}>
              <Ruby w={w} />
            </span>
          );
        }
        return (
          <span
            key={i}
            className={`tok ${cls}${props.activeIdx === i ? " active" : ""}`}
            title={wordTitle(w, saved)}
            role="button"
            tabIndex={0}
            onClick={(e) => props.onWord!(i, e.currentTarget)}
            onKeyDown={(e) => {
              if (e.key === "Enter") props.onWord!(i, e.currentTarget);
            }}
          >
            <Ruby w={w} />
          </span>
        );
      })}
    </>
  );
}
