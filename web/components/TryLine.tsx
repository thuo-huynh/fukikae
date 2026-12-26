"use client";
import Image from "next/image";
import { useState } from "react";
import picture from "../../ui/public/sample/kyoto.jpg";
import { ENTRIES, LINES } from "../lib/lines";
import { Back, Next } from "./Icons";

const ROLE = { subject: "chủ ngữ", verb: "động từ", setPhrase: "cụm cố định", particle: "trợ từ" } as const;

/** The Study screen in small: a real Line whose words can be looked up. */
export function TryLine() {
  const [at, setAt] = useState(1);
  const [chosen, setChosen] = useState("静か");
  const line = LINES[at];
  const entry = ENTRIES[chosen];
  const go = (by: number) => {
    const next = (at + by + LINES.length) % LINES.length;
    setAt(next);
    setChosen(LINES[next].words.find((w) => w.surface in ENTRIES)!.surface);
  };
  return (
    <section className="stage" aria-label="Thử tra từ trong một câu">
      <div className="stage-picture">
        <Image src={picture} alt="" fill sizes="(max-width: 900px) 100vw, 860px" preload />
      </div>
      <div className="stage-line">
        <p className="line" lang="ja">
          {line.words.map((w, i) => {
            const text = w.ruby.map((r, j) =>
              r.reading ? (
                <ruby key={j}>
                  {r.text}
                  <rt>{r.reading}</rt>
                </ruby>
              ) : (
                <span key={j}>{r.text}</span>
              ),
            );
            const role = w.role && (
              <span className="role" lang="vi">
                {ROLE[w.role]}
              </span>
            );
            return w.surface in ENTRIES ? (
              <button key={i} className={`w ${w.role ?? ""}`} aria-pressed={chosen === w.surface} onClick={() => setChosen(w.surface)}>
                <span>{text}</span>
                {role}
              </button>
            ) : (
              <span key={i} className={`w ${w.role ?? ""}`}>
                <span>{text}</span>
                {role}
              </span>
            );
          })}
        </p>
        <p className="line-vi">{line.vi}</p>
        <div className="stage-nav">
          <button className="icon-btn" onClick={() => go(-1)} aria-label="Câu trước">
            <Back />
          </button>
          <span className="num">{line.at}</span>
          <button className="icon-btn" onClick={() => go(1)} aria-label="Câu sau">
            <Next />
          </button>
          <span className="muted small">Câu mẫu. Bấm vào một từ để tra thử.</span>
        </div>
      </div>
      <div className="lookup" aria-live="polite">
        <p className="lookup-word">
          <b lang="ja">{entry.lemma ?? chosen}</b> <span lang="ja">{entry.reading}</span> <span className="muted">{entry.romaji}</span>
        </p>
        <dl>
          {entry.hanViet && (
            <div>
              <dt>Hán Việt</dt>
              <dd>
                <b>{entry.hanViet}</b>
              </dd>
            </div>
          )}
          <div>
            <dt>Từ loại</dt>
            <dd>{entry.kind}</dd>
          </div>
          <div>
            <dt>Nghĩa</dt>
            <dd>{entry.meaning}</dd>
          </div>
          {entry.lemma && (
            <div>
              <dt>Trong câu</dt>
              <dd lang="ja">{chosen}</dd>
            </div>
          )}
        </dl>
      </div>
    </section>
  );
}
