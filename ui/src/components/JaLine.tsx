import type { Word } from "../types";

const ROLE_CLASS: Record<string, string> = { subject: "hl hl-blue", verb: "hl hl-pink", setPhrase: "hl hl-yellow", particle: "part" };
const ROLE_NAME: Record<string, string> = { subject: "chủ ngữ", verb: "động từ", setPhrase: "cụm cố định", particle: "trợ từ" };
const PUNCT = /^[\p{P}\p{S}\s]+$/u;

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

export function wordClass(w: Word, saved: boolean) {
  const base = saved ? "hl hl-orange" : w.role ? ROLE_CLASS[w.role] : "";
  return `${base}${w.uncertain ? " unsure" : ""}`;
}

export function wordTitle(w: Word, saved: boolean) {
  const role = w.role ? ROLE_NAME[w.role] + (w.uncertain ? ", app chưa chắc" : "") : "";
  return [saved ? "đã lưu" : "", role].filter(Boolean).join(" · ") || undefined;
}

/**
 * A Japanese Line as Words. Clickable Words open a Lookup; particles and punctuation stay plain.
 * `highlight` marks one dictionary form (the reviewed word).
 */
export function JaLine(props: {
  words: Word[];
  isSaved: (w: Word) => boolean;
  onWord?: (idx: number, el: HTMLElement) => void;
  activeIdx?: number | null;
  highlight?: { lemma: string; reading: string };
}) {
  return (
    <>
      {props.words.map((w, i) => {
        const saved = props.isSaved(w);
        const hit = props.highlight && w.lemma === props.highlight.lemma && w.lemmaReading === props.highlight.reading;
        const cls = hit ? "hl hl-orange" : wordClass(w, saved);
        if (!props.onWord || w.role === "particle" || PUNCT.test(w.surface)) {
          return cls ? (
            <span key={i} className={cls} title={wordTitle(w, saved)}>
              <Ruby w={w} />
            </span>
          ) : (
            <Ruby key={i} w={w} />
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
