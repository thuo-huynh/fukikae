import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, errorText, inTauri, mediaUrl } from "../api";
import { JaLine } from "../components/JaLine";
import { Popup } from "../components/Popup";
import { Icon } from "../Icons";
import { fmtTime, isSavedWord, lineAt, savedKey } from "../lib";
import type { Line, SavedWord, Study as StudyData, Word } from "../types";
import { href, typing, useSettings, useToast } from "../ui";
import { subsLabel } from "./Home";

type View = "both" | "vi" | "jp";
type Mode = "watch" | "loop";
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5];
const VIEWS: View[] = ["both", "vi", "jp"];

export function Study({ id, lineId }: { id: number; lineId?: number }) {
  const toast = useToast();
  const { settings } = useSettings();
  const [data, setData] = useState<StudyData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedWord[]>([]);
  const [cur, setCur] = useState(0);
  const [timeMs, setTimeMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [furi, setFuri] = useState(settings.default_furigana !== "off");
  const [roles, setRoles] = useState(settings.default_roles !== "off");
  const [view, setView] = useState<View>("both");
  const [mode, setMode] = useState<Mode>("watch");
  const [loops, setLoops] = useState(3);
  const [speed, setSpeed] = useState(1);
  const [tab, setTab] = useState<"subs" | "saved">("subs");
  const [query, setQuery] = useState("");
  const [popup, setPopup] = useState<{ idx: number; el: HTMLElement } | null>(null);
  const [editVi, setEditVi] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const loopLeft = useRef(0);
  const pendingUnsave = useRef(new Map<string, number>());
  const listRef = useRef<HTMLOListElement>(null);

  const load = useCallback(async () => {
    try {
      const [d, s] = await Promise.all([api.study(id), api.savedWords()]);
      setData(d);
      setSaved(s);
      return d;
    } catch (e) {
      setError(errorText(e));
      return null;
    }
  }, [id]);

  useEffect(() => {
    load().then((d) => {
      if (!d) return;
      const at = d.lines.findIndex((l) => l.id === (lineId ?? d.source.progressLineId));
      setCur(Math.max(0, at));
    });
  }, [load, lineId]);

  const lines = data?.lines ?? [];
  const line: Line | undefined = lines[cur];
  const savedSet = useMemo(() => new Set(saved.map((w) => savedKey(w.lemma, w.reading))), [saved]);
  const isSaved = useCallback((w: Word) => isSavedWord(savedSet, w), [savedSet]);
  const here = useMemo(() => saved.filter((w) => w.examples.some((e) => e.sourceId === id)), [saved, id]);

  // Follow playback closely (timeupdate alone fires only every ~250 ms).
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const v = video.current;
      if (v) {
        const ms = v.currentTime * 1000;
        setTimeMs(ms);
        const i = lineAt(lines, ms);
        const l = lines[cur];
        const looping = mode === "loop" && l && loopLeft.current > 1;
        if (looping && ms >= l.endMs) {
          loopLeft.current -= 1;
          v.currentTime = l.startMs / 1000;
        } else if (looping && i > cur && ms < l.endMs) {
          // The next Line overlaps this one's end: stay until this one finishes.
        } else if (i >= 0 && i !== cur) {
          setCur(i);
          loopLeft.current = loops;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, lines, cur, mode, loops]);

  // Remember position: saved 1 s after the Line stops changing, and when leaving the screen.
  const pendingProgress = useRef<number | null>(null);
  useEffect(() => {
    if (!line) return;
    pendingProgress.current = line.id;
    const t = window.setTimeout(() => {
      pendingProgress.current = null;
      api.setProgress(id, line.id).catch(() => {});
    }, 1000);
    return () => window.clearTimeout(t);
  }, [line, id]);
  useEffect(
    () => () => {
      if (pendingProgress.current != null) api.setProgress(id, pendingProgress.current).catch(() => {});
    },
    [id],
  );

  useEffect(() => {
    listRef.current?.querySelector(".line.current")?.scrollIntoView({ block: "nearest" });
  }, [cur]);

  useEffect(() => {
    if (video.current) video.current.playbackRate = speed;
  }, [speed]);

  const seekTo = useCallback(
    (i: number, play = false) => {
      const l = lines[i];
      if (!l) return;
      setCur(i);
      setPopup(null);
      loopLeft.current = loops;
      const v = video.current;
      if (v) {
        v.currentTime = Math.max(0, l.startMs) / 1000;
        setTimeMs(l.startMs);
        if (play) v.play().catch(() => {});
      }
    },
    [lines, loops],
  );

  const toggle = useCallback(() => {
    const v = video.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => {});
    else v.pause();
  }, []);

  const shift = async (deltaMs: number) => {
    if (!data) return;
    const offsetMs = Math.round((data.source.offsetMs + deltaMs) / 100) * 100;
    const d = offsetMs - data.source.offsetMs;
    setData({ ...data, source: { ...data.source, offsetMs }, lines: data.lines.map((l) => ({ ...l, startMs: l.startMs + d, endMs: l.endMs + d })) });
    api.setOffset(id, offsetMs).catch((e) => toast(errorText(e)));
  };

  // Keyboard shortcuts (spec 5.2).
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (typing(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "a") seekTo(cur - 1, playing);
      else if (k === "d") seekTo(cur + 1, playing);
      else if (k === "r") seekTo(cur, true);
      else if (k === "f") setFuri((f) => !f);
      else if (k === "v") setView((v) => VIEWS[(VIEWS.indexOf(v) + 1) % 3]);
      else if (k === " ") {
        if (e.target instanceof HTMLButtonElement) return;
        e.preventDefault();
        toggle();
      } else return;
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [cur, playing, seekTo, toggle]);

  if (error)
    return (
      <main className="screen screen-home">
        <div className="home">
          <p className="field-err" role="alert">
            <Icon name="info" />
            <span>{error}</span>
          </p>
          <a className="btn btn-quiet" href={href({ name: "home" })}>
            Về trang chủ
          </a>
        </div>
      </main>
    );
  if (!data || !line) return <main className="screen screen-study" aria-busy="true" />;

  const src = data.source;
  const duration = src.durationMs ?? lines[lines.length - 1].endMs;
  const machine = lines.some((l) => l.vi?.machine);
  const q = query.trim().toLowerCase();
  const shown = lines.map((l, i) => ({ l, i })).filter(({ l }) => !q || l.ja.includes(query.trim()) || l.words.some((w) => w.reading.includes(q)) || (l.vi?.text.toLowerCase().includes(q) ?? false));
  const flags = here.flatMap((w) => w.examples.filter((e) => e.sourceId === id && e.atMs != null).map((e) => ({ at: e.atMs!, w: w.lemma })));
  const popupWord = popup ? line.words[popup.idx] : null;

  const saveWord = async (lemma: string, reading: string, meaning: string) => {
    // Saving again during an unsave's undo window keeps the word.
    const key = savedKey(lemma, reading);
    const pending = pendingUnsave.current.get(key);
    if (pending != null) {
      window.clearTimeout(pending);
      pendingUnsave.current.delete(key);
    }
    try {
      await api.saveWord(lemma, reading, meaning, line.id, line.startMs);
      setSaved(await api.savedWords());
      setPopup(null);
      toast(`Đã lưu ${lemma} kèm câu ở ${fmtTime(line.startMs)}`);
    } catch (e) {
      toast(errorText(e));
    }
  };

  const unsave = (w: SavedWord) => {
    // Hidden at once; deleted when the undo window closes.
    const key = savedKey(w.lemma, w.reading);
    setSaved((s) => s.filter((x) => x.id !== w.id));
    const timer = window.setTimeout(() => {
      pendingUnsave.current.delete(key);
      api.unsave(w.id).catch((e) => toast(errorText(e)));
    }, 5000);
    pendingUnsave.current.set(key, timer);
    toast(`Đã bỏ lưu ${w.lemma}`, () => {
      window.clearTimeout(timer);
      pendingUnsave.current.delete(key);
      setSaved((s) => [w, ...s]);
    });
  };

  return (
    <main className={`screen screen-study${furi ? "" : " furi-off"}${roles ? "" : " roles-off"}`}>
      <div className="study">
        <header className="topbar">
          <a className="icon-btn" href={href({ name: "home" })} aria-label="Quay lại trang chủ">
            <Icon name="back" className="" />
          </a>
          <div className="title-block">
            <h1>
              <span lang="ja">{src.title}</span>
            </h1>
            <p className="meta">
              Video · {fmtTime(duration)} · {subsLabel(src)}
            </p>
          </div>
          <div className="seg seg-mode" role="tablist" aria-label="Chế độ học">
            <button role="tab" type="button" aria-selected={mode === "watch"} onClick={() => setMode("watch")}>
              Xem
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={mode === "loop"}
              onClick={() => {
                setMode("loop");
                loopLeft.current = loops;
              }}
            >
              Lặp câu
            </button>
          </div>
        </header>

        <section className="player" aria-label="Video">
          <video
            ref={video}
            src={src.mediaPath ? mediaUrl(src.mediaPath) : undefined}
            poster={inTauri ? undefined : "/sample-scene.svg"}
            preload="auto"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onLoadedMetadata={() => seekTo(cur)}
            onTimeUpdate={(e) => !playing && setTimeMs(e.currentTarget.currentTime * 1000)}
            onError={() => inTauri && setMediaError(true)}
            onClick={toggle}
          />
          {mediaError && (
            <div className="player-error" role="alert">
              <Icon name="film" className="ico big" />
              <p>Không phát được video. File gốc có thể đã bị đổi chỗ hoặc xoá. Phụ đề và từ đã lưu vẫn dùng được.</p>
            </div>
          )}
          <div className="player-bar">
            <button className="pb-btn" type="button" aria-label={playing ? "Dừng" : "Phát"} onClick={toggle}>
              {playing ? (
                <svg viewBox="0 0 24 24" aria-hidden="true" className="i-play">
                  <rect x="6" y="5" width="4" height="14" rx="1" />
                  <rect x="14" y="5" width="4" height="14" rx="1" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" aria-hidden="true" className="i-play">
                  <path d="M7 4.5v15l12.5-7.5z" />
                </svg>
              )}
            </button>
            <span className="time">
              {fmtTime(timeMs)} / {fmtTime(duration)}
            </span>
            <div
              className="scrub"
              role="slider"
              tabIndex={0}
              aria-label="Thanh thời gian. Cờ cam là từ đã lưu"
              aria-valuemin={0}
              aria-valuemax={Math.round(duration / 1000)}
              aria-valuenow={Math.round(timeMs / 1000)}
              aria-valuetext={fmtTime(timeMs)}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                const ms = ((e.clientX - r.left) / r.width) * duration;
                if (video.current) video.current.currentTime = ms / 1000;
                setTimeMs(ms);
                const i = lineAt(lines, ms);
                if (i >= 0) setCur(i);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                  e.preventDefault();
                  e.stopPropagation();
                  if (video.current) video.current.currentTime += e.key === "ArrowLeft" ? -5 : 5;
                }
              }}
            >
              <span className="scrub-fill" style={{ width: `${(timeMs / duration) * 100}%` }} />
              {flags.map((f, i) => (
                <span key={i} className="flag" style={{ left: `${(f.at / duration) * 100}%` }} title={f.w} />
              ))}
              <span className="scrub-knob" style={{ left: `${(timeMs / duration) * 100}%` }} />
            </div>
            <button className="pb-btn" type="button" aria-label="Toàn màn hình" onClick={() => video.current?.requestFullscreen().catch(() => {})}>
              <Icon name="full" className="" />
            </button>
          </div>
        </section>

        <section className="stage" aria-label="Câu đang phát">
          <div className="stage-top">
            <span className="line-count">
              Câu {cur + 1} / {lines.length}
            </span>
            <div className="stage-tools">
              <button className="chip-toggle" type="button" aria-pressed={furi} onClick={() => setFuri(!furi)}>
                Furigana <kbd>F</kbd>
              </button>
              <button className="chip-toggle" type="button" aria-pressed={roles} onClick={() => setRoles(!roles)}>
                Tô ngữ pháp
              </button>
            </div>
          </div>
          <p className="jp-line" lang="ja">
            <JaLine words={line.words} isSaved={isSaved} activeIdx={popup?.idx} onWord={(idx, el) => setPopup({ idx, el })} />
          </p>
          {editVi != null ? (
            <form
              className="vi-edit"
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await api.setTranslation(line.id, editVi);
                  setData({ ...data, lines: lines.map((l) => (l.id === line.id ? { ...l, vi: editVi.trim() ? { text: editVi.trim(), machine: false } : l.vi } : l)) });
                  setEditVi(null);
                  toast("Đã lưu bản dịch của bạn");
                } catch (err) {
                  toast(errorText(err));
                }
              }}
            >
              <label className="sr-only" htmlFor="vi-edit">
                Bản dịch của bạn
              </label>
              <input id="vi-edit" className="field" value={editVi} onChange={(e) => setEditVi(e.target.value)} autoFocus onKeyDown={(e) => e.key === "Escape" && setEditVi(null)} />
              <button className="btn btn-primary sm" type="submit">
                Lưu
              </button>
              <button className="btn btn-quiet sm" type="button" onClick={() => setEditVi(null)}>
                Huỷ
              </button>
            </form>
          ) : (
            <p className="vi-line">
              {line.vi ? line.vi.text : <span className="muted">Chưa có bản Việt cho câu này.</span>}
              {line.vi?.machine && <span className="mt-flag">Dịch máy</span>}
              <button className="icon-btn sm vi-edit-btn" type="button" aria-label="Sửa bản dịch" onClick={() => setEditVi(line.vi?.text ?? "")}>
                <Icon name="edit" className="" />
              </button>
            </p>
          )}
        </section>

        {mode === "loop" && (
          <section className="mode-panel" aria-live="polite">
            <div className="loop-row">
              <strong>Lặp câu hiện tại</strong>
              <div className="stepper">
                <button type="button" aria-label="Bớt một lần" onClick={() => setLoops((n) => Math.max(1, n - 1))}>
                  <Icon name="minus" />
                </button>
                <output>{loops} lần</output>
                <button type="button" aria-label="Thêm một lần" onClick={() => setLoops((n) => Math.min(10, n + 1))}>
                  <Icon name="plus" />
                </button>
              </div>
              <span className="muted small">Tự chuyển câu sau khi lặp xong</span>
            </div>
          </section>
        )}

        <div className="transport">
          <button className="btn btn-quiet" type="button" onClick={() => seekTo(cur - 1, playing)} disabled={cur === 0}>
            <Icon name="prev" />
            Câu trước <kbd>A</kbd>
          </button>
          <button className="btn btn-quiet" type="button" onClick={() => seekTo(cur, true)}>
            <Icon name="replay" />
            Nghe lại <kbd>R</kbd>
          </button>
          <button className="btn btn-quiet" type="button" onClick={() => seekTo(cur + 1, playing)} disabled={cur === lines.length - 1}>
            Câu sau <kbd>D</kbd>
            <Icon name="next" />
          </button>
          <span className="grow" />
          <span className="offset" role="group" aria-label="Lệch phụ đề">
            <span className="speed-label">Lệch phụ đề</span>
            <button className="icon-btn sm" type="button" aria-label="Phụ đề sớm hơn 0,1 giây" onClick={() => shift(-100)}>
              <Icon name="minus" className="" />
            </button>
            <output className="offset-val">
              {src.offsetMs > 0 ? "+" : ""}
              {(src.offsetMs / 1000).toFixed(1).replace(".", ",")} s
            </output>
            <button className="icon-btn sm" type="button" aria-label="Phụ đề muộn hơn 0,1 giây" onClick={() => shift(100)}>
              <Icon name="plus" className="" />
            </button>
          </span>
          <span className="speed-wrap">
            <span className="speed-label" id="speed-label">
              Tốc độ
            </span>
            <div className="seg seg-speed" role="radiogroup" aria-labelledby="speed-label">
              {SPEEDS.map((s) => (
                <button key={s} type="button" role="radio" aria-checked={speed === s} onClick={() => setSpeed(s)}>
                  {String(s).replace(".", ",")}
                </button>
              ))}
            </div>
          </span>
        </div>
      </div>

      <aside className={`side${view === "both" ? "" : ` view-${view}`}`} aria-label="Khung học">
        <div className="tabs" role="tablist" aria-label="Khung học">
          <button role="tab" type="button" aria-selected={tab === "subs"} onClick={() => setTab("subs")}>
            Phụ đề
          </button>
          <button role="tab" type="button" aria-selected={tab === "saved"} onClick={() => setTab("saved")}>
            Từ đã lưu <span className="count">{here.length}</span>
          </button>
        </div>

        {tab === "subs" ? (
          <div className="tab-body">
            <div className="side-tools">
              <div className="seg seg-view" role="radiogroup" aria-label="Kiểu hiển thị">
                {(
                  [
                    ["both", "Song ngữ"],
                    ["vi", "Bản dịch"],
                    ["jp", "Gốc"],
                  ] as const
                ).map(([v, label]) => (
                  <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)}>
                    {label}
                    {v === "both" && <kbd>V</kbd>}
                  </button>
                ))}
              </div>
              <ul className="legend" aria-label="Chú thích màu ngữ pháp">
                <li>
                  <span className="hl hl-blue">chủ ngữ</span>
                </li>
                <li>
                  <span className="hl hl-pink">động từ</span>
                </li>
                <li>
                  <span className="hl hl-yellow">cụm cố định</span>
                </li>
                <li>
                  <span className="part-sample">trợ từ</span>
                </li>
                <li>
                  <span className="unsure">chưa chắc</span>
                </li>
                <li>
                  <span className="hl hl-orange">đã lưu</span>
                </li>
              </ul>
              <label className="search">
                <Icon name="search" />
                <span className="sr-only">Tìm trong phụ đề</span>
                <input type="search" placeholder="Tìm chữ trong phụ đề" value={query} onChange={(e) => setQuery(e.target.value)} />
              </label>
            </div>
            {machine && (
              <p className="mt-note">
                <span className="mt-flag">Dịch máy</span> Bản Việt do máy dịch, nên đọc để hiểu ý. Bấm biểu tượng bút để sửa.
              </p>
            )}
            <ol className="lines" ref={listRef}>
              {shown.map(({ l, i }) => (
                <li
                  key={l.id}
                  className={`line${i === cur ? " current" : ""}`}
                  aria-current={i === cur ? "true" : undefined}
                  tabIndex={0}
                  onClick={() => seekTo(i, playing)}
                  onKeyDown={(e) => e.key === "Enter" && seekTo(i, playing)}
                >
                  <span className="ts">{fmtTime(l.startMs)}</span>
                  <div>
                    <div className="lj" lang="ja">
                      <JaLine words={l.words} isSaved={isSaved} />
                    </div>
                    <div className="lv">{l.vi?.text}</div>
                  </div>
                </li>
              ))}
            </ol>
            {shown.length === 0 && <p className="empty">Không có câu nào chứa chữ này. Thử tìm bằng kana hoặc tiếng Việt.</p>}
          </div>
        ) : (
          <div className="tab-body">
            <SavedList words={here} sourceId={id} onSeek={(lineId) => seekTo(lines.findIndex((l) => l.id === lineId), false)} onUnsave={unsave} onChanged={(w) => setSaved((s) => s.map((x) => (x.id === w.id ? w : x)))} />
          </div>
        )}
      </aside>

      {popup && popupWord && (
        <Popup
          key={`${line.id}-${popup.idx}`}
          word={popupWord}
          anchor={popup.el}
          onClose={() => setPopup(null)}
          onSave={saveWord}
          onCorrectReading={async (reading) => {
            try {
              await api.correctReading(line.id, popup.idx, reading);
              await load();
              setPopup(null);
              toast("Đã sửa cách đọc cho câu này");
            } catch (e) {
              toast(errorText(e));
            }
          }}
        />
      )}
    </main>
  );
}

function SavedList(props: { words: SavedWord[]; sourceId: number; onSeek: (lineId: number) => void; onUnsave: (w: SavedWord) => void; onChanged: (w: SavedWord) => void }) {
  const toast = useToast();
  const [editing, setEditing] = useState<{ id: number; text: string } | null>(null);
  if (props.words.length === 0) return <p className="empty">Chưa lưu từ nào trong video này. Bấm một từ trong câu rồi chọn Lưu từ.</p>;
  return (
    <ul className="word-list">
      {props.words.map((w) => {
        const ex = w.examples.find((e) => e.sourceId === props.sourceId);
        return (
          <li className="saved" key={w.id}>
            <span className="w hl hl-orange" lang="ja">
              {w.lemma}
            </span>
            <span className="r" lang="ja">
              {w.reading}
            </span>
            {editing?.id === w.id ? (
              <form
                className="m edit-m"
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await api.setMeaning(w.id, editing.text);
                    props.onChanged({ ...w, meaningVi: editing.text.trim() });
                    setEditing(null);
                    toast("Đã lưu nghĩa mới");
                  } catch (err) {
                    toast(errorText(err));
                  }
                }}
              >
                <label className="sr-only" htmlFor={`edit-${w.id}`}>
                  Nghĩa của bạn
                </label>
                <input className="field sm" id={`edit-${w.id}`} value={editing.text} onChange={(e) => setEditing({ id: w.id, text: e.target.value })} autoFocus onKeyDown={(e) => e.key === "Escape" && setEditing(null)} />
                <button className="btn btn-primary sm" type="submit">
                  Lưu
                </button>
              </form>
            ) : (
              <span className="m">{w.meaningVi || <span className="muted">chưa ghi nghĩa</span>}</span>
            )}
            <span className="row-acts">
              {ex && (
                <button className="when link-btn" type="button" title="Mở lại câu gốc" onClick={() => props.onSeek(ex.lineId)}>
                  {ex.atMs != null ? fmtTime(ex.atMs) : "câu gốc"}
                </button>
              )}
              <button className="icon-btn sm" type="button" aria-label={`Sửa nghĩa ${w.lemma}`} onClick={() => setEditing({ id: w.id, text: w.meaningVi })}>
                <Icon name="edit" className="" />
              </button>
              <button className="icon-btn sm" type="button" aria-label={`Bỏ lưu ${w.lemma}`} onClick={() => props.onUnsave(w)}>
                <Icon name="trash" className="" />
              </button>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
