import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorText, mediaUrl } from "../api";
import { JaLine } from "../components/JaLine";
import { Icon } from "../Icons";
import { fmtInterval, fmtTime } from "../lib";
import type { Grade, ReviewCard } from "../types";
import { href, typing, useToast } from "../ui";

const GRADES: { g: Grade; label: string; cls: string }[] = [
  { g: "Again", label: "Lại", cls: "g-again" },
  { g: "Hard", label: "Khó", cls: "g-hard" },
  { g: "Good", label: "Được", cls: "g-good" },
  { g: "Easy", label: "Dễ", cls: "g-easy" },
];

const hasKanji = (s: string) => /[㐀-鿿々]/.test(s);

/** Plays one Line of the original video in a hidden player. */
function useClip() {
  const audio = useRef<HTMLVideoElement | null>(null);
  const stopAt = useRef(0);
  useEffect(() => () => audio.current?.pause(), []);
  return useCallback(async (lineId: number) => {
    const c = await api.clip(lineId);
    if (!c.mediaPath) throw "Không tìm thấy video gốc của câu này.";
    let v = audio.current;
    if (!v) {
      v = document.createElement("video");
      v.preload = "auto";
      v.ontimeupdate = () => {
        if (v!.currentTime * 1000 >= stopAt.current) v!.pause();
      };
      audio.current = v;
    }
    const url = mediaUrl(c.mediaPath);
    if (v.src !== url) v.src = url;
    stopAt.current = c.endMs;
    v.currentTime = c.startMs / 1000;
    await v.play();
  }, []);
}

export function Review({ onDue }: { onDue: (n: number) => void }) {
  const toast = useToast();
  const [queue, setQueue] = useState<ReviewCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(false);
  const [tally, setTally] = useState({ again: 0, total: 0 });
  const play = useClip();
  const grading = useRef(false);

  const load = useCallback(() => {
    setError(null);
    api.reviewQueue().then(
      (q) => {
        setQueue(q);
        setI(0);
        setShown(false);
        onDue(q.length);
      },
      (e) => setError(errorText(e)),
    );
  }, [onDue]);
  useEffect(load, [load]);

  const card = queue?.[i];
  const grade = useCallback(
    async (g: Grade) => {
      if (!card || !queue || grading.current) return;
      grading.current = true;
      try {
        await api.grade(card.savedWordId, g);
        setTally((t) => ({ again: t.again + (g === "Again" ? 1 : 0), total: t.total + 1 }));
        setI(i + 1);
        setShown(false);
        onDue(queue.length - i - 1);
      } catch (e) {
        toast(errorText(e));
      } finally {
        grading.current = false;
      }
    },
    [card, queue, i, onDue, toast],
  );

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (typing(e) || !card) return;
      if (e.key === " ") {
        if (e.target instanceof HTMLButtonElement) return;
        e.preventDefault();
        setShown(true);
      }
      const g = { "1": "Again", "2": "Hard", "3": "Good", "4": "Easy" }[e.key] as Grade | undefined;
      if (g && shown) grade(g);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [card, shown, grade]);

  if (error)
    return (
      <main className="screen screen-review">
        <div className="review">
          <p className="field-err" role="alert">
            <Icon name="info" />
            <span>{error}</span>
          </p>
        </div>
      </main>
    );
  if (!queue) return <main className="screen screen-review" aria-busy="true" />;

  const total = queue.length;
  const head = (
    <header className="review-head">
      <h1>Ôn tập</h1>
      {total > 0 && (
        <>
          <span className="muted">
            Thẻ {Math.min(i + 1, total)} / {total}
          </span>
          <span className="meter wide" aria-hidden="true">
            <span style={{ width: `${(i / total) * 100}%` }} />
          </span>
        </>
      )}
    </header>
  );

  if (!card) {
    const done = tally.total > 0;
    return (
      <main className="screen screen-review">
        <div className="review">
          {head}
          <article className="card done-card">
            <span className="done-ico">
              <Icon name="check" />
            </span>
            <h2>{done ? `Xong ${tally.total} thẻ hôm nay` : "Không có thẻ nào đến hạn"}</h2>
            <p className="muted">
              {done
                ? tally.again > 0
                  ? `${tally.total - tally.again} thẻ nhớ tốt, ${tally.again} thẻ sẽ quay lại sớm hơn.`
                  : "Bạn nhớ hết các thẻ hôm nay."
                : "Khi bạn lưu từ lúc học, thẻ ôn sẽ hiện ở đây đúng lúc sắp quên."}
            </p>
            <div className="toggles">
              <a className="btn btn-primary" href={href({ name: "home" })}>
                Về trang chủ
              </a>
              {done && (
                <button className="btn btn-quiet" type="button" onClick={load}>
                  Kiểm tra thẻ mới
                </button>
              )}
            </div>
          </article>
        </div>
      </main>
    );
  }

  const ex = card.example;
  const entry = card.entries[0];
  return (
    <main className="screen screen-review">
      <div className="review">
        {head}
        <article className="card" aria-live="polite">
          {ex ? (
            <p className="card-context" lang="ja">
              <JaLine words={ex.words} isSaved={() => false} highlight={{ lemma: card.lemma, reading: card.reading }} />
            </p>
          ) : (
            <p className="card-context" lang="ja">
              <span className="hl hl-orange">{card.lemma}</span>
            </p>
          )}
          {ex?.sourceKind === "localVideo" && (
            <button className="btn btn-quiet sm" type="button" onClick={() => play(ex.lineId).catch((e) => toast(errorText(e)))}>
              <Icon name="speaker" />
              Nghe câu gốc
            </button>
          )}
          {shown && (
            <div className="card-back">
              <p className="card-word" lang="ja">
                {hasKanji(card.lemma) && card.reading !== card.lemma ? (
                  <ruby>
                    {card.lemma}
                    <rt>{card.reading}</rt>
                  </ruby>
                ) : (
                  card.lemma
                )}
              </p>
              <p className="card-mean">{card.meaningVi || <span className="muted">Bạn chưa ghi nghĩa cho từ này</span>}</p>
              <p className="muted">
                {[
                  card.hanViet.length ? `Hán Việt ${card.hanViet.map((h) => h.readings[0]).join(" ")}` : "",
                  card.romaji,
                  entry?.senses[0]?.pos[0] ?? "",
                  entry ? entry.senses.slice(0, 2).map((s) => s.glosses.slice(0, 3).join("; ")).join(" · ") : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              {ex && (
                <a className="src-link" href={href({ name: "study", id: ex.sourceId, line: ex.lineId })}>
                  Mở lại {ex.atMs != null ? `ở ${fmtTime(ex.atMs)} ` : ""}trong <span lang="ja">{ex.sourceTitle}</span>
                </a>
              )}
            </div>
          )}
        </article>
        {shown ? (
          <div className="grades">
            {GRADES.map((g, n) => (
              <button key={g.g} className={`grade ${g.cls}`} type="button" onClick={() => grade(g.g)}>
                <b>{g.label}</b>
                <span>{fmtInterval(card.nextDueMs[n])}</span>
                <kbd>{n + 1}</kbd>
              </button>
            ))}
          </div>
        ) : (
          <div className="reveal-row">
            <button className="btn btn-primary wide" type="button" onClick={() => setShown(true)}>
              Hiện đáp án <kbd>Space</kbd>
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
