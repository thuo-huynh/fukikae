import { Fragment, useState } from "react";
import type { Entry } from "../types";

/** What a word means: the first senses in Vietnamese, with JMdict's English one press away.
 *  A sense without Vietnamese shows its English. With `onPick`, each meaning can be pressed. */
export function Meanings({ entry, onPick }: { entry: Entry; onPick?: (meaning: string) => void }) {
  const [english, setEnglish] = useState(false);
  const senses = entry.senses.slice(0, 3);
  const translated = senses.filter((s) => s.meanings.length > 0).length;
  return (
    <>
      {senses.map((s, i) => (
        <span key={i} className="sense">
          {s.meanings.map((m, n) => (
            <Fragment key={m}>
              {n > 0 && "; "}
              {onPick ? (
                <button className="meaning" type="button" title="Đưa vào nghĩa của bạn" onClick={() => onPick(m)}>
                  {m}
                </button>
              ) : (
                m
              )}
            </Fragment>
          ))}
          {(english || s.meanings.length === 0) && (
            <span className={s.meanings.length > 0 ? "sense-en muted" : "sense-en"} lang="en">
              {s.glosses.join("; ")}
            </span>
          )}
        </span>
      ))}
      <span className="sense-foot">
        {translated > 0 && <span className="mt-flag">Dịch máy</span>}
        {translated > 0 ? (
          <button className="link-btn" type="button" aria-expanded={english} onClick={() => setEnglish(!english)}>
            {english ? "Ẩn tiếng Anh" : "Xem tiếng Anh"}
          </button>
        ) : (
          <span className="muted small">Từ này chưa có nghĩa tiếng Việt.</span>
        )}
      </span>
    </>
  );
}

/** `meaning` added to what the learner has written, once. */
export function withMeaning(written: string, meaning: string): string {
  const parts = written.split(";").map((p) => p.trim()).filter(Boolean);
  return parts.includes(meaning) ? written : [...parts, meaning].join("; ");
}
