import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { api, errorText, inTauri, mediaUrl } from "../api";
import { JaLine } from "../components/JaLine";
import { Popup } from "../components/Popup";
import { JobBar, ModelOffer, useJob, useModelReady } from "../components/Jobs";
import { DictationPanel, ShadowPanel } from "../components/Practice";
import { type MediaCtl, videoCtl, YouTubeFrame, ytErrorText } from "../components/YouTube";
import { SUBTITLE_EXTS } from "../exts";
import { Icon } from "../Icons";
import { fmtTime, isSavedWord, lineAt, savedKey } from "../lib";
import type { Line, SavedWord, Study as StudyData, Word } from "../types";
import { href, RELOAD_EVENT, typing, useToast } from "../ui";
import { useSettings } from "../settings";
import { useVoice } from "../components/Voice";
import { KIND, subsLabel } from "./Home";

type View = "both" | "vi" | "jp";
type Mode = "watch" | "loop" | "shadow" | "listen";
const MODES: [Mode, string][] = [
  ["watch", "Xem"],
  ["loop", "Lặp câu"],
  ["shadow", "Shadowing"],
  ["listen", "Luyện nghe"],
];
// PDF and pasted text have no recording: Shadowing and Luyện nghe read Lines with the offline voice.
const DOC_MODES: [Mode, string][] = [
  ["watch", "Đọc"],
  ["shadow", "Shadowing"],
  ["listen", "Luyện nghe"],
];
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
  const [revealed, setRevealed] = useState<Set<number>>(new Set());
  const [loops, setLoops] = useState(3);
  const [speed, setSpeed] = useState(1);
  const [tab, setTab] = useState<"subs" | "saved">("subs");
  const [query, setQuery] = useState("");
  const [popup, setPopup] = useState<{ idx: number; el: HTMLElement } | null>(null);
  const [editVi, setEditVi] = useState<string | null>(null);
  const [mediaError, setMediaError] = useState(false);
  const [ytError, setYtError] = useState<number | "offline" | null>(null);
  const ctl = useRef<MediaCtl | null>(null);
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

  const captions = useJob("captions", id, () => void load());
  const translate = useJob("translate", id, () => void load());
  const mtReady = useModelReady("translation");
  const speechReady = useModelReady("speech");

  // Paste a link and everything happens (ADR 0008): captions when there are none,
  // then machine translation for Lines without Vietnamese. Each runs once per visit.
  const autoCaptions = useRef(false);
  const autoTranslate = useRef(false);
  useEffect(() => {
    if (!data || autoCaptions.current || captions.job.running || !speechReady) return;
    const video = data.source.kind === "youtube" || data.source.kind === "localVideo";
    if (video && data.lines.length === 0) {
      autoCaptions.current = true;
      captions.start();
    }
  });
  useEffect(() => {
    if (!data || autoTranslate.current || translate.job.running || captions.job.running || !mtReady) return;
    if (data.lines.length > 0 && data.lines.some((l) => !l.vi)) {
      autoTranslate.current = true;
      translate.start();
    }
  });
  const { speak: speakLine, credit, note: voiceNote } = useVoice();

  // A video in a format the window cannot play (HEVC) is converted by itself, once per visit
  // (ADR 0011). `null` until the app has looked at the file.
  const convert = useJob("convert", id, () => {});
  const [unplayable, setUnplayable] = useState<boolean | null>(null);
  const startConvert = useRef(convert.start);
  startConvert.current = convert.start;
  const isLocal = data?.source.kind === "localVideo";
  useEffect(() => {
    if (!isLocal) return;
    api.needsConversion(id).then(
      (need) => {
        setUnplayable(!!need);
        if (need) startConvert.current();
      },
      () => setUnplayable(false),
    );
  }, [isLocal, id]);
  const wasConverting = useRef(false);
  useEffect(() => {
    if (wasConverting.current && !convert.job.running) {
      // Finished, stopped or failed: play the copy if there is one now.
      load().then(() => api.needsConversion(id)).then((need) => setUnplayable(!!need), () => {});
    }
    wasConverting.current = convert.job.running;
  }, [convert.job.running, load, id]);

  useEffect(() => {
    load().then((d) => {
      if (!d) return;
      const at = d.lines.findIndex((l) => l.id === (lineId ?? d.source.progressLineId));
      setCur(Math.max(0, at));
    });
  }, [load, lineId]);

  // Subtitles dropped on the window while studying are added to this Source.
  useEffect(() => {
    const reload = () => void load();
    window.addEventListener(RELOAD_EVENT, reload);
    return () => window.removeEventListener(RELOAD_EVENT, reload);
  }, [load]);

  const kind = data?.source.kind ?? "localVideo";
  const doc = kind === "pdf" || kind === "text";

  // YouTube needs the network: losing it pauses the video and says so; Lines keep working.
  useEffect(() => {
    if (kind !== "youtube") return;
    const off = () => {
      ctl.current?.pause();
      setYtError("offline");
    };
    const on = () => setYtError((e) => (e === "offline" ? null : e));
    window.addEventListener("offline", off);
    window.addEventListener("online", on);
    return () => {
      window.removeEventListener("offline", off);
      window.removeEventListener("online", on);
    };
  }, [kind]);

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
      const v = ctl.current;
      if (v) {
        const ms = v.time();
        setTimeMs(ms);
        const i = lineAt(lines, ms);
        const l = lines[cur];
        const looping = mode === "loop" && l && loopLeft.current > 1;
        const stopAtEnd = (mode === "shadow" || mode === "listen") && l;
        if (stopAtEnd && ms >= l.endMs) {
          // Shadowing and Luyện nghe pause after each Line for the learner's turn.
          v.pause();
        } else if (looping && ms >= l.endMs) {
          loopLeft.current -= 1;
          v.seek(l.startMs);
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
    ctl.current?.rate(speed);
  }, [speed]);

  const seekTo = useCallback(
    (i: number, play = false) => {
      const l = lines[i];
      if (!l) return;
      setCur(i);
      setPopup(null);
      loopLeft.current = loops;
      if (doc && play) speakLine(l.ja);
      const v = ctl.current;
      if (v && !doc) {
        v.seek(l.startMs);
        setTimeMs(l.startMs);
        if (play) v.play();
      }
    },
    [lines, loops, doc, speakLine],
  );

  const toggle = useCallback(() => {
    const v = ctl.current;
    if (!v) return;
    if (v.paused()) v.play();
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
      const practice = mode === "shadow" || mode === "listen";
      if (k === "a") seekTo(cur - 1, playing || practice);
      else if (k === "d") seekTo(cur + 1, playing || practice);
      else if (k === "r") seekTo(cur, true);
      else if (k === "f") setFuri((f) => !f);
      else if (k === "v") setView((v) => VIEWS[(VIEWS.indexOf(v) + 1) % 3]);
      else if (k === " " && !doc) {
        if (e.target instanceof HTMLButtonElement) return;
        e.preventDefault();
        toggle();
      } else return;
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [cur, playing, seekTo, toggle, doc, mode]);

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
  if (!data) return <main className="screen screen-study" aria-busy="true" />;

  const src = data.source;
  const ytPlayer = kind === "youtube" && (
    <>
      <YouTubeFrame
        videoId={src.mediaPath}
        onReady={(c) => {
          ctl.current = c;
          c.rate(speed);
          if (line) c.seek(line.startMs);
        }}
        onPlaying={setPlaying}
        onError={setYtError}
      />
      {ytError != null && (
        <div className="player-error" role="alert">
          <Icon name={ytError === "offline" ? "offline" : "yt"} className="ico big" />
          <p>{ytErrorText(ytError)}</p>
        </div>
      )}
    </>
  );
  if (!line) return <NoLines src={src} player={ytPlayer} onAdded={load} captions={captions} convert={convert} />;

  const duration = src.durationMs ?? lines[lines.length - 1].endMs;
  const machine = lines.some((l) => l.vi?.machine);
  const q = query.trim().toLowerCase();
  const shown = lines.map((l, i) => ({ l, i })).filter(({ l }) => !q || l.ja.includes(query.trim()) || l.words.some((w) => w.reading.includes(q)) || (l.vi?.text.toLowerCase().includes(q) ?? false));
  const flags = here.flatMap((w) => w.examples.filter((e) => e.sourceId === id && e.atMs != null).map((e) => ({ at: e.atMs!, w: w.lemma })));
  const popupWord = popup ? line.words[popup.idx] : null;
  const hidden = mode === "listen" && !revealed.has(line.id);

  const saveWord = async (lemma: string, reading: string, meaning: string) => {
    // Saving again during an unsave's undo window keeps the word.
    const key = savedKey(lemma, reading);
    const pending = pendingUnsave.current.get(key);
    if (pending != null) {
      window.clearTimeout(pending);
      pendingUnsave.current.delete(key);
    }
    try {
      await api.saveWord(lemma, reading, meaning, line.id, doc ? null : line.startMs);
      setSaved(await api.savedWords());
      setPopup(null);
      toast(doc ? `Đã lưu ${lemma} kèm câu này` : `Đã lưu ${lemma} kèm câu ở ${fmtTime(line.startMs)}`);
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
              {doc
                ? `${KIND[kind].label} · ${lines.length} câu${kind === "pdf" ? ` · ${lines[lines.length - 1].page ?? 1} trang` : ""} · ${subsLabel(src)}`
                : `${KIND[kind].label} · ${fmtTime(duration)} · ${subsLabel(src)}`}
            </p>
          </div>
          <div className="seg seg-mode" role="tablist" aria-label="Chế độ học">
            {(doc ? DOC_MODES : MODES).map(([m, label]) => (
              <button
                key={m}
                role="tab"
                type="button"
                aria-selected={mode === m}
                onClick={() => {
                  setMode(m);
                  loopLeft.current = loops;
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </header>

        {doc ? (
          <DocPane src={src} lines={lines} cur={cur} onPick={(i) => seekTo(i)} />
        ) : (
        <section className={`player${kind === "youtube" ? " player-yt" : ""}`} aria-label="Video">
          {kind === "youtube" ? ytPlayer : unplayable == null ? null : unplayable ? (
            <div className="player-error" role="status">
              <Icon name="film" className="ico big" />
              {convert.job.running ? (
                <>
                  <p>
                    Đang chuyển video sang định dạng phát được
                    {convert.job.total > 0 && ` · ${Math.floor((convert.job.done / convert.job.total) * 100)}%`}
                  </p>
                  <p className="small">Chỉ phải chờ một lần. Trong lúc đó bạn vẫn đọc câu, tra từ và lưu từ được. File gốc giữ nguyên.</p>
                  <button className="btn btn-quiet sm" type="button" onClick={convert.cancel}>
                    Dừng
                  </button>
                </>
              ) : (
                <>
                  <p>{convert.job.error ?? "Video này cần chuyển định dạng thì mới phát được."}</p>
                  <button className="btn btn-primary sm" type="button" onClick={convert.start}>
                    Chuyển để xem
                  </button>
                </>
              )}
            </div>
          ) : <video
            ref={(v) => {
              if (v) ctl.current = videoCtl(v);
            }}
            src={src.mediaPath ? mediaUrl(src.mediaPath) : undefined}
            poster={inTauri ? undefined : "/sample-scene.svg"}
            preload="auto"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onLoadedMetadata={() => seekTo(cur)}
            onTimeUpdate={(e) => !playing && setTimeMs(e.currentTarget.currentTime * 1000)}
            onError={() => inTauri && setMediaError(true)}
            onClick={toggle}
          />}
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
                ctl.current?.seek(ms);
                setTimeMs(ms);
                const i = lineAt(lines, ms);
                if (i >= 0) setCur(i);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                  e.preventDefault();
                  e.stopPropagation();
                  const c = ctl.current;
                  if (c) c.seek(c.time() + (e.key === "ArrowLeft" ? -5000 : 5000));
                }
              }}
            >
              <span className="scrub-fill" style={{ width: `${(timeMs / duration) * 100}%` }} />
              {flags.map((f, i) => (
                <span key={i} className="flag" style={{ left: `${(f.at / duration) * 100}%` }} title={f.w} />
              ))}
              <span className="scrub-knob" style={{ left: `${(timeMs / duration) * 100}%` }} />
            </div>
            <button className="pb-btn" type="button" aria-label="Toàn màn hình" onClick={() => ctl.current?.fullscreen()}>
              <Icon name="full" className="" />
            </button>
          </div>
        </section>
        )}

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
              {doc && (
                <button className="chip-toggle" type="button" onClick={() => speakLine(line.ja)} title={credit ?? "Giọng đọc offline"}>
                  <Icon name="speaker" /> Nghe <kbd>R</kbd>
                </button>
              )}
            </div>
          </div>
          {hidden ? (
            <p className="jp-line jp-hidden" aria-label="Câu đang ẩn">
              {"●".repeat(Math.min(12, Math.max(3, line.words.length)))}
            </p>
          ) : (
            <p className="jp-line" lang="ja">
              <JaLine words={line.words} isSaved={isSaved} activeIdx={popup?.idx} onWord={(idx, el) => setPopup({ idx, el })} />
            </p>
          )}
          {hidden ? null : editVi != null ? (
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

        {mode === "shadow" && <ShadowPanel line={line} canPlayOriginal onPlayOriginal={() => seekTo(cur, true)} />}
        {mode === "listen" && <DictationPanel line={line} onChecked={() => setRevealed((r) => new Set(r).add(line.id))} />}
        {doc && voiceNote}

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
          {!doc && (
            <button className="btn btn-quiet" type="button" onClick={() => seekTo(cur, true)}>
              <Icon name="replay" />
              Nghe lại <kbd>R</kbd>
            </button>
          )}
          <button className="btn btn-quiet" type="button" onClick={() => seekTo(cur + 1, playing)} disabled={cur === lines.length - 1}>
            Câu sau <kbd>D</kbd>
            <Icon name="next" />
          </button>
          <span className="grow" />
          {!doc && <>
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
          </>}
        </div>
      </div>

      <aside className={`side${view === "both" ? "" : ` view-${view}`}`} aria-label="Khung học">
        <div className="tabs" role="tablist" aria-label="Khung học">
          <button role="tab" type="button" aria-selected={tab === "subs"} onClick={() => setTab("subs")}>
            {doc ? "Câu" : "Phụ đề"}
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
                <input type="search" placeholder={doc ? "Tìm chữ trong bài" : "Tìm chữ trong phụ đề"} value={query} onChange={(e) => setQuery(e.target.value)} />
              </label>
            </div>
            <JobBar kind="captions" job={captions.job} onCancel={captions.cancel} />
            <JobBar kind="translate" job={translate.job} onCancel={translate.cancel} />
            {captions.job.error && (
              <p className="field-err small" role="alert">
                <Icon name="info" />
                <span>{captions.job.error}</span>
              </p>
            )}
            {kind === "localVideo" && src.jaOrigin === "whisper" && !captions.job.running && (
              <div className="mt-offer">
                <span className="small">Phụ đề do Whisper tạo. Nếu lần trước bị dừng giữa chừng, tạo lại để có đủ cả video.</span>
                <button className="btn btn-quiet sm" type="button" onClick={captions.start}>
                  <Icon name="wave" /> Tạo lại
                </button>
              </div>
            )}
            {translate.job.error && (
              <p className="field-err small" role="alert">
                <Icon name="info" />
                <span>{translate.job.error}</span>
              </p>
            )}
            {!translate.job.running && !captions.job.running && lines.some((l) => !l.vi) &&
              (mtReady ? (
                <div className="mt-offer">
                  <span className="small">{lines.filter((l) => !l.vi).length} câu chưa có tiếng Việt.</span>
                  <button className="btn btn-quiet sm" type="button" onClick={translate.start}>
                    <Icon name="translate" /> Dịch máy
                  </button>
                </div>
              ) : (
                mtReady === false && <ModelOffer id="translation" what="mô hình dịch máy NLLB để tự dịch các câu chưa có tiếng Việt" />
              ))}
            {machine && (
              <p className="mt-note">
                <span className="mt-flag">Dịch máy</span> Bản Việt do máy dịch, nên đọc để hiểu ý. Bấm biểu tượng bút để sửa.
              </p>
            )}
            <ol className="lines" aria-label="Các câu" ref={listRef}>
              {shown.map(({ l, i }) => (
                <li
                  key={l.id}
                  className={`line${i === cur ? " current" : ""}${mode === "listen" && !revealed.has(l.id) ? " masked" : ""}`}
                  aria-current={i === cur ? "true" : undefined}
                  tabIndex={0}
                  onClick={() => seekTo(i, playing)}
                  onKeyDown={(e) => e.key === "Enter" && seekTo(i, playing)}
                >
                  <span className="ts">{doc ? (l.page != null ? `tr.${l.page}` : i + 1) : fmtTime(l.startMs)}</span>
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

/** The original document beside the study panel: the PDF itself, or the pasted text with the selected Line marked. */
function DocPane({ src, lines, cur, onPick }: { src: StudyData["source"]; lines: Line[]; cur: number; onPick: (i: number) => void }) {
  const page = lines[cur]?.page ?? 1;
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    ref.current?.querySelector("mark")?.scrollIntoView({ block: "nearest" });
  }, [cur]);
  if (src.kind === "pdf")
    return (
      <section className="doc-pane" aria-label="Trang PDF gốc">
        {inTauri ? <iframe className="pdf-frame" title={src.title} src={`${mediaUrl(src.mediaPath)}#page=${page}`} /> : <p className="muted pdf-frame">Trang PDF {page} hiện ở đây khi chạy trong app.</p>}
      </section>
    );
  return (
    <article className="doc-text" lang="ja" ref={ref} aria-label="Văn bản gốc">
      {lines.map((l, i) =>
        i === cur ? (
          <mark key={l.id} className="sel">
            {l.ja}
          </mark>
        ) : (
          <span key={l.id} className="doc-sent" onClick={() => onPick(i)}>
            {l.ja}
          </span>
        ),
      )}
    </article>
  );
}

/** A YouTube video without Japanese captions: it still plays, and waits for a subtitle file. */
function NoLines({ src, player, onAdded, captions, convert }: { src: StudyData["source"]; player: ReactNode; onAdded: () => void; captions: ReturnType<typeof useJob>; convert: ReturnType<typeof useJob> }) {
  const toast = useToast();
  const speechReady = useModelReady("speech");
  const local = src.kind === "localVideo" || src.kind === "youtube";
  const [err, setErr] = useState<string | null>(null);
  const pick = async () => {
    if (!inTauri) return;
    const picked = await openDialog({ multiple: true, title: "Chọn phụ đề tiếng Nhật (và tiếng Việt nếu có)", filters: [{ name: "Phụ đề", extensions: SUBTITLE_EXTS }] });
    if (!picked) return;
    try {
      await api.attachSubtitles(src.id, Array.isArray(picked) ? picked : [picked]);
      toast("Đã thêm phụ đề");
      onAdded();
    } catch (e) {
      setErr(errorText(e));
    }
  };
  return (
    <main className="screen screen-study">
      <div className="study">
        <header className="topbar">
          <a className="icon-btn" href={href({ name: "home" })} aria-label="Quay lại trang chủ">
            <Icon name="back" className="" />
          </a>
          <div className="title-block">
            <h1>
              <span lang="ja">{src.title}</span>
            </h1>
            <p className="meta">{KIND[src.kind].label} · chưa có phụ đề tiếng Nhật</p>
          </div>
        </header>
        {player && <section className="player player-yt" aria-label="Video">{player}</section>}
      </div>
      <aside className="side" aria-label="Thêm phụ đề">
        <div className="side-pad no-lines">
          <h2 className="side-h">Video này chưa có phụ đề tiếng Nhật</h2>
          {local ? (
            <>
              <p className="muted">
                {src.kind === "youtube" ? "Fukikae sẽ lấy riêng phần âm thanh (không tải video), nghe và tự tạo phụ đề ngay trên máy." : "Fukikae nghe video và tự tạo phụ đề tiếng Nhật ngay trên máy."} Câu nào xong là học được câu đó, rồi tự dịch sang tiếng Việt. Video 10 phút mất khoảng 5 đến 10 phút.
              </p>
              {captions.job.running ? (
                <JobBar kind="captions" job={captions.job} onCancel={captions.cancel} />
              ) : speechReady ? (
                <button className="btn btn-primary" type="button" onClick={captions.start}>
                  <Icon name="wave" />
                  Tạo phụ đề bằng Whisper
                </button>
              ) : (
                speechReady === false && <ModelOffer id="speech" also="translation" what="mô hình tạo phụ đề Whisper" />
              )}
              <JobBar kind="convert" job={convert.job} onCancel={convert.cancel} />
              {captions.job.error && (
                <p className="field-err" role="alert">
                  <Icon name="info" />
                  <span>{captions.job.error}</span>
                </p>
              )}
              <p className="muted small">Hoặc dùng file phụ đề .srt, .ass, .vtt bạn đã có:</p>
            </>
          ) : (
            <p className="muted">YouTube không có phụ đề tiếng Nhật cho video này, hoặc app chưa đọc được. Bạn vẫn xem được video. Để học từng câu, thêm file phụ đề .srt, .ass hoặc .vtt tiếng Nhật (và tiếng Việt nếu có).</p>
          )}
          <button className={`btn ${local ? "btn-quiet" : "btn-primary"}`} type="button" onClick={pick}>
            <Icon name="folder" />
            Chọn file phụ đề
          </button>
          <p className="muted small">Hoặc kéo thả file phụ đề vào cửa sổ.</p>
          {err && (
            <p className="field-err" role="alert">
              <Icon name="info" />
              <span>{err}</span>
            </p>
          )}
        </div>
      </aside>
    </main>
  );
}
