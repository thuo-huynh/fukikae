import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorText, mediaUrl, onEvent } from "../api";
import { Cover } from "../components/Cover";
import { JaLine } from "../components/JaLine";
import { Popup } from "../components/Popup";
import { Empty, Failed, Loading } from "../components/State";
import { useVoice } from "../components/Voice";
import { YouTubeFrame } from "../components/YouTube";
import { Icon } from "../Icons";
import { fmtInterval, fmtTime } from "../lib";
import { useLibrary } from "../library";
import type { MediaCtl } from "../playback";
import { useSettings } from "../settings";
import type { Grade, ReviewCard, SavedWord } from "../types";
import { href, typing, useToast } from "../ui";
import { hush } from "../voice";

const GRADES: [Grade, string][] = [
  ["Again", "Lại"],
  ["Hard", "Khó"],
  ["Good", "Được"],
  ["Easy", "Dễ"],
];

/** Plays one Line of a local video, sound only. */
function useClip() {
  const audio = useRef<HTMLVideoElement | null>(null);
  const stopAt = useRef(0);
  const stop = useCallback(() => audio.current?.pause(), []);
  useEffect(() => stop, [stop]);
  const play = useCallback(async (lineId: number) => {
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
  return { play, stop };
}

/**
 * A YouTube Example plays in a small embedded player (YouTube allows no other way), stopping at
 * the end of its Line. `onReady` gives the way to play it.
 */
function YouTubeClip({ lineId, onReady, onFail }: { lineId: number; onReady: (play: () => void) => void; onFail: () => void }) {
  const [clip, setClip] = useState<{ id: string; start: number; end: number } | null>(null);
  const timer = useRef(0);
  useEffect(() => {
    api.clip(lineId).then((c) => setClip({ id: c.mediaPath, start: c.startMs, end: c.endMs }), onFail);
    return () => window.clearInterval(timer.current);
  }, [lineId, onFail]);
  const player = useRef<MediaCtl | null>(null);
  useEffect(() => onEvent("window-hidden", () => player.current?.pause()), []);
  if (!clip) return null;
  const ready = (c: MediaCtl) => {
    player.current = c;
    c.seek(clip.start);
    c.pause();
    onReady(() => {
      c.seek(clip.start);
      c.play();
      window.clearInterval(timer.current);
      timer.current = window.setInterval(() => {
        if (c.time() < clip.end) return;
        c.pause();
        window.clearInterval(timer.current);
      }, 100);
    });
  };
  return (
    <div className="yt-clip">
      <YouTubeFrame videoId={clip.id} onReady={ready} onPlaying={() => {}} onError={onFail} />
    </div>
  );
}

/** The sound of one Card: the original Line, or the offline voice when there is none. */
function useSound(card: ReviewCard | undefined) {
  const toast = useToast();
  const clip = useClip();
  const { speak, speakIfReady, note } = useVoice();
  const [noVideo, setNoVideo] = useState(false);
  const youtube = useRef<(() => void) | null>(null);
  /** Asked to play before the player was there. */
  const early = useRef(false);

  const ex = card?.example;
  const text = ex?.ja ?? card?.reading ?? "";
  const from = ex?.sourceKind === "localVideo" ? "video" : ex?.sourceKind === "youtube" && !noVideo ? "youtube" : "voice";
  useEffect(() => {
    setNoVideo(false);
    youtube.current = null;
    early.current = false;
    return () => {
      clip.stop();
      hush();
    };
  }, [card?.savedWordId, clip.stop]);

  const quiet = useCallback(() => {
    clip.stop();
    hush();
    early.current = false;
  }, [clip.stop]);
  useEffect(() => onEvent("window-hidden", quiet), [quiet]);

  /** `asked`: the learner pressed the button, so say what is wrong. */
  const play = (asked: boolean) => {
    if (from === "voice") (asked ? speak : speakIfReady)(text);
    else if (from === "youtube") {
      if (youtube.current) youtube.current();
      else early.current = true;
    } else clip.play(ex!.lineId).catch((e) => (asked ? toast(errorText(e)) : speakIfReady(text)));
  };
  const onReady = useCallback((start: () => void) => {
    youtube.current = start;
    if (early.current) start();
  }, []);
  const onFail = useCallback(() => {
    setNoVideo(true);
    if (early.current) speakIfReady(text);
  }, [text, speakIfReady]);

  const player = from === "youtube" && ex ? <YouTubeClip key={ex.lineId} lineId={ex.lineId} onReady={onReady} onFail={onFail} /> : null;
  return { play, player, note, label: from !== "voice" ? "Nghe câu gốc" : ex ? "Nghe câu" : "Nghe từ" };
}

export function Review({ onDue }: { onDue: (n: number) => void }) {
  const toast = useToast();
  const { settings } = useSettings();
  const { home } = useLibrary();
  const [queue, setQueue] = useState<ReviewCard[] | null>(null);
  const [saved, setSaved] = useState<SavedWord[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [i, setI] = useState(0);
  const [shown, setShown] = useState(false);
  const [tally, setTally] = useState({ again: 0, total: 0 });
  const [look, setLook] = useState<{ idx: number; el: HTMLElement } | null>(null);
  const grading = useRef(false);

  const load = useCallback(() => {
    setError(null);
    Promise.all([api.reviewQueue(), api.savedWords()]).then(
      ([cards, words]) => {
        setQueue(cards);
        setSaved(words);
        setI(0);
        setShown(false);
        onDue(cards.length);
      },
      (e) => setError(errorText(e)),
    );
  }, [onDue]);
  useEffect(load, [load]);

  const card = queue?.[i];
  const sound = useSound(card);
  const flip = () => {
    if (shown) return;
    setShown(true);
    if (settings.autoplay_example === "on") sound.play(false);
  };
  const grade = async (g: Grade) => {
    if (!card || !queue || !shown || grading.current) return;
    grading.current = true;
    try {
      await api.grade(card.savedWordId, g);
      setTally((t) => ({ again: t.again + (g === "Again" ? 1 : 0), total: t.total + 1 }));
      setLook(null);
      setI(i + 1);
      setShown(false);
      onDue(queue.length - i - 1);
    } catch (e) {
      toast(errorText(e));
    } finally {
      grading.current = false;
    }
  };

  const keys = useRef((_: KeyboardEvent) => {});
  keys.current = (e) => {
    if (typing(e) || !card || look || document.querySelector("[aria-modal]")) return;
    if (e.key === " " && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault();
      flip();
    }
    const g = GRADES[Number(e.key) - 1]?.[0];
    if (g && !e.ctrlKey && !e.altKey) grade(g);
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const closeLook = useCallback(() => setLook(null), []);
  const refresh = async () => setSaved(await api.savedWords());

  if (error)
    return (
      <main className="page">
        <h1>Ôn tập</h1>
        <Failed
          error={error}
          next={
            <button className="btn btn-quiet" type="button" onClick={load}>
              Thử lại
            </button>
          }
        />
      </main>
    );
  if (!queue)
    return (
      <main className="page">
        <Loading>Đang chuẩn bị thẻ ôn</Loading>
      </main>
    );
  if (!card)
    return (
      <main className="page">
        <h1>Ôn tập</h1>
        <Finished tally={tally} saved={saved} onAgain={load} />
      </main>
    );

  const ex = card.example;
  const entry = card.entries[0];
  const source = ex && home?.library.find((l) => l.id === ex.sourceId);
  return (
    <main className="page review">
      <header className="review-head">
        <h1>Ôn tập</h1>
        <span className="num">
          <span className="sr-only">Thẻ </span>
          {i + 1} / {queue.length}
        </span>
        <span className="meter" aria-hidden="true">
          <span style={{ width: `${(i / queue.length) * 100}%` }} />
        </span>
      </header>
      <section className="review-front" aria-label="Mặt trước">
        <p className={`review-line${ex ? "" : " alone"}`} lang="ja">
          {ex ? (
            <JaLine
              ja={ex.ja}
              words={ex.words}
              highlight={{ lemma: card.lemma, reading: card.reading }}
              activeIdx={look?.idx}
              onWord={shown ? (idx, el) => setLook({ idx, el }) : undefined}
            />
          ) : (
            <span className="w hit">{card.lemma}</span>
          )}
        </p>
        {sound.player}
        <div className="acts">
          <button className="btn btn-quiet" type="button" onClick={() => sound.play(true)}>
            <Icon name="speaker" />
            {sound.label}
          </button>
        </div>
        {sound.note}
      </section>
      {shown && (
        <section className="review-back" aria-label="Đáp án" aria-live="polite">
          <div className="answer">
            <h2>
              <span lang="ja">{card.lemma}</span>
              {card.reading !== card.lemma && (
                <span className="answer-reading" lang="ja">
                  {card.reading}
                </span>
              )}
              {card.meaningVi ? <span>{card.meaningVi}</span> : <span className="muted small">Bạn chưa ghi nghĩa cho từ này</span>}
            </h2>
            <dl className="facts">
              {card.hanViet.length > 0 && (
                <>
                  <dt>Hán Việt</dt>
                  <dd>
                    <b>{card.hanViet.map((h) => h.readings[0]).join(" ")}</b>
                  </dd>
                </>
              )}
              <dt>JMdict</dt>
              <dd>
                {entry ? (
                  entry.senses.slice(0, 3).map((s, n) => (
                    <span key={n} className="sense">
                      {s.glosses.join("; ")}
                    </span>
                  ))
                ) : (
                  <span className="muted">Không có trong từ điển</span>
                )}
              </dd>
              {ex?.vi && (
                <>
                  <dt>Cả câu</dt>
                  <dd>
                    {ex.vi.text} {ex.vi.machine && <span className="mt-flag">Dịch máy</span>}
                  </dd>
                </>
              )}
            </dl>
          </div>
          {ex && (
            <a className="review-source" href={href({ name: "study", id: ex.sourceId, line: ex.lineId })}>
              {source && <Cover item={source} />}
              <span className="small">
                Mở lại {ex.atMs != null ? `ở ${fmtTime(ex.atMs)} ` : ""}trong <span lang="ja">{ex.sourceTitle}</span>
              </span>
            </a>
          )}
        </section>
      )}
      <span className="grow" />
      {shown ? (
        <div className="grades" role="group" aria-label="Bạn nhớ từ này thế nào">
          {GRADES.map(([g, label], n) => (
            <button key={g} className="grade" type="button" onClick={() => grade(g)}>
              <span>
                <b>{label}</b>
                <small>{fmtInterval(card.nextDueMs[n])}</small>
              </span>
              <kbd>{n + 1}</kbd>
            </button>
          ))}
        </div>
      ) : (
        <div className="acts">
          <button className="btn btn-primary lg" type="button" onClick={flip}>
            Hiện đáp án <kbd>Space</kbd>
          </button>
        </div>
      )}
      {look && ex && (
        <Popup
          word={ex.words[look.idx]}
          anchor={look.el}
          onClose={closeLook}
          onSave={async (lemma, reading, meaning) => {
            await api.saveWord(lemma, reading, meaning, ex.lineId, ex.atMs);
            await refresh();
            closeLook();
            toast(`Đã lưu ${lemma} kèm câu này`);
          }}
          onCorrectReading={async (reading) => {
            await api.correctReading(ex.lineId, look.idx, reading);
            const same = (await api.reviewQueue()).find((c) => c.savedWordId === card.savedWordId);
            if (same) setQueue((q) => q && q.map((c) => (c === card ? same : c)));
            closeLook();
            toast("Đã sửa cách đọc cho câu này");
          }}
          onMeaning={async (id, meaning) => {
            await api.setMeaning(id, meaning);
            await refresh();
            if (id === card.savedWordId) setQueue((q) => q && q.map((c) => (c === card ? { ...c, meaningVi: meaning } : c)));
            toast("Đã lưu nghĩa mới");
          }}
        />
      )}
    </main>
  );
}

/** No Card left: after a session, before the next one is due, or before any word was saved. */
function Finished({ tally, saved, onAgain }: { tally: { again: number; total: number }; saved: SavedWord[]; onAgain: () => void }) {
  const home = (
    <a className="btn btn-primary" href={href({ name: "home" })}>
      Về trang chủ
    </a>
  );
  if (tally.total > 0)
    return (
      <Empty
        icon="check"
        title={`Xong ${tally.total} thẻ hôm nay`}
        action={
          <>
            {home}
            <button className="btn btn-quiet" type="button" onClick={onAgain}>
              Kiểm tra thẻ mới
            </button>
          </>
        }
      >
        {tally.again > 0 ? `${tally.total - tally.again} thẻ nhớ tốt, ${tally.again} thẻ sẽ quay lại sớm hơn.` : "Bạn nhớ hết các thẻ vừa ôn."}
      </Empty>
    );
  if (saved.length === 0)
    return (
      <Empty
        icon="bookmark"
        title="Chưa có từ nào để ôn"
        action={
          <a className="btn btn-primary" href={href({ name: "library" })}>
            Mở thư viện
          </a>
        }
      >
        Mở một bài, bấm một từ trong câu rồi chọn Lưu từ. Mỗi từ đã lưu thành một thẻ, hiện ở đây đúng lúc bạn sắp quên.
      </Empty>
    );
  const next = Math.min(...saved.map((w) => Date.parse(w.dueAt))) - Date.now();
  if (next <= 0)
    return (
      <Empty
        icon="check"
        title="Đã ôn đủ số thẻ của hôm nay"
        action={
          <>
            {home}
            <a className="btn btn-quiet" href={href({ name: "settings", tab: "learning" })}>
              Đổi số thẻ mỗi ngày
            </a>
          </>
        }
      >
        Vẫn còn thẻ đến hạn. Chúng chờ tới ngày mai.
      </Empty>
    );
  return (
    <Empty icon="check" title="Không có thẻ nào đến hạn" action={home}>
      Thẻ gần nhất đến hạn sau {fmtInterval(next)}.
    </Empty>
  );
}
