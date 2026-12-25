import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, errorText } from "../api";
import { JobBar, ModelOffer, useJob, useModelReady } from "../components/Jobs";
import { Segmented, Select } from "../components/Controls";
import { LookupColumn } from "../components/Lookup";
import { LineList, NearLines, type View, VIEWS } from "../components/Lines";
import { NoLines } from "../components/NoLines";
import { DocPane, Player } from "../components/Player";
import { DictationPanel, DictationResult, LoopPanel, ShadowPanel } from "../components/Practice";
import { SavedHere } from "../components/SavedHere";
import { StageLine, Translation } from "../components/Stage";
import { Failed, Loading } from "../components/State";
import { Timeline } from "../components/Timeline";
import { useVoice } from "../components/Voice";
import { Icon } from "../Icons";
import { fmtTime, isSavedWord, savedKey } from "../lib";
import { KIND, subsLabel } from "../library";
import { usePlayback } from "../playback";
import { setVideoColor } from "../playing";
import { useSettings } from "../settings";
import { Key, useKeymap, useShortcut } from "../shortcuts";
import { matches } from "../text";
import type { Dictation, Line, MiniStyle, SavedWord, Study as StudyData } from "../types";
import { href, RELOAD_EVENT, useToast } from "../ui";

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
const SPEEDS = [50, 75, 100, 125, 150];
const speedText = (percent: number) => `${String(percent / 100).replace(".", ",")}×`;
const NONE: Line[] = [];
export const MINI: Record<MiniStyle, string> = { strip: "Dải ngang", square: "Vuông", wide: "Rộng có phụ đề" };

export function Study({ id, lineId }: { id: number; lineId?: number }) {
  const toast = useToast();
  const keys = useKeymap();
  const { settings, set } = useSettings();
  const [data, setData] = useState<StudyData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<SavedWord[]>([]);
  // How this lesson opens comes from Settings; changes made here stay here.
  const [furi, setFuri] = useState(settings.default_furigana === "on");
  const [roles, setRoles] = useState(settings.default_roles === "on");
  const [view, setView] = useState(settings.default_view as View);
  const [speed, setSpeed] = useState(Number(settings.speed));
  const [loops, setLoops] = useState(Number(settings.loops));
  const [mode, setMode] = useState<Mode>("watch");
  /** Lines the learner may read in Luyện nghe, with how they did if they typed it. */
  const [heard, setHeard] = useState<Map<number, Dictation | null>>(new Map());
  const [tab, setTab] = useState<"subs" | "saved">("subs");
  const [query, setQuery] = useState("");
  const [look, setLook] = useState<{ line: Line; idx: number; resume: boolean } | null>(null);
  const looked = useRef<HTMLElement | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const listScroll = useRef(0);
  /** Focus mode and the small window are the same screen drawn differently, so the video never reloads. */
  const [layout, setLayout] = useState<"normal" | "focus" | "mini">("normal");
  const pendingUnsave = useRef(new Map<string, number>());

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

  const byVideo = settings.accent === "video";
  useEffect(() => {
    if (!byVideo) return;
    let here = true;
    api.coverColor(id).then((c) => here && setVideoColor(c), () => {});
    return () => {
      here = false;
      setVideoColor(null);
    };
  }, [id, byVideo]);

  const lines = data?.lines ?? NONE;
  const kind = data?.source.kind ?? "localVideo";
  const doc = kind === "pdf" || kind === "text";
  const { speak, note: voiceNote } = useVoice();
  const stops = mode === "listen" || (mode === "shadow" && settings.pause_after_line === "on");
  const playback = usePlayback({ lines, times: mode === "loop" ? loops : 1, stopAfterLine: stops, rate: speed / 100, read: doc ? speak : null });
  const { cur, setCur, playing, round, clock, ctl, seek, jump, toggle } = playback;
  const line: Line | undefined = lines[cur];

  // ---------- captions and machine translation (ADR 0008) ----------

  const captions = useJob("captions", id, () => void load());
  const translate = useJob("translate", id, () => void load());
  const mtReady = useModelReady("translation", "translation-best");
  const speechReady = useModelReady("speech", "speech-light");
  const wordsReady = useModelReady("words");
  const ffmpegReady = useModelReady("ffmpeg");
  const ytdlpReady = useModelReady("ytdlp");
  const audioReady = ffmpegReady && (kind !== "youtube" || ytdlpReady);
  // Paste a link and everything happens, each step once per visit.
  const autoCaptions = useRef(false);
  const autoTranslate = useRef(false);
  useEffect(() => {
    if (!data || autoCaptions.current || captions.job.running || !speechReady || !audioReady) return;
    if (!doc && data.lines.length === 0) {
      autoCaptions.current = true;
      captions.start();
    }
  });
  useEffect(() => {
    if (!data || settings.auto_translate !== "on" || autoTranslate.current || translate.job.running || captions.job.running || !mtReady) return;
    if (data.lines.some((l) => !l.vi)) {
      autoTranslate.current = true;
      translate.start();
    }
  });

  // ---------- where the learner is ----------

  useEffect(() => {
    load().then((d) => {
      if (!d) return;
      const i = Math.max(
        0,
        d.lines.findIndex((l) => l.id === (lineId ?? d.source.progressLineId)),
      );
      setCur(i);
      clock.set(d.lines[i]?.startMs ?? 0);
    });
  }, [load, lineId, setCur, clock]);
  // Subtitles dropped on the window while studying are added to this Source.
  useEffect(() => {
    const reload = () => void load();
    window.addEventListener(RELOAD_EVENT, reload);
    return () => window.removeEventListener(RELOAD_EVENT, reload);
  }, [load]);

  // UniDic arrived while the lesson is open: the same Lines come back split into Words.
  const unsplit = data?.hasWords === false;
  useEffect(() => {
    if (wordsReady && unsplit) void load();
  }, [wordsReady, unsplit, load]);

  // The position is saved 1 s after the Line stops changing, and when leaving the screen.
  const at = line?.id;
  const unsavedPlace = useRef<number | null>(null);
  useEffect(() => {
    if (at == null) return;
    unsavedPlace.current = at;
    const t = window.setTimeout(() => {
      unsavedPlace.current = null;
      api.setProgress(id, at).catch(() => {});
    }, 1000);
    return () => window.clearTimeout(t);
  }, [at, id]);
  useEffect(
    () => () => {
      if (unsavedPlace.current != null) api.setProgress(id, unsavedPlace.current).catch(() => {});
    },
    [id],
  );

  const goTo = (i: number, play: boolean) => {
    if (!lines[i]) return;
    setLook(null);
    seek(i, play || !!look?.resume);
  };
  // In Shadowing and Luyện nghe the video waits between Lines, so moving on means hearing the next one.
  const goOn = playing || mode === "shadow" || mode === "listen";
  const pick = useRef((_: number) => {});
  pick.current = (i) => {
    if (mode === "listen" && lines[i]) setHeard((h) => (h.has(lines[i].id) ? h : new Map(h).set(lines[i].id, null)));
    goTo(i, playing);
  };
  const onPick = useCallback((i: number) => pick.current(i), []);

  useShortcut("prev", () => goTo(cur - 1, goOn));
  useShortcut("next", () => goTo(cur + 1, goOn));
  useShortcut("replay", () => goTo(cur, true));
  useShortcut("furigana", () => setFuri((f) => !f));
  useShortcut("view", () => setView((v) => VIEWS[(VIEWS.findIndex(([x]) => x === v) + 1) % VIEWS.length][0]));
  useShortcut("play", doc || !line ? null : toggle);

  // ---------- focus mode and the small window ----------

  const miniStyles: MiniStyle[] = kind === "youtube" ? ["square", "wide"] : ["strip", "square", "wide"];
  const wanted = settings.mini_style as MiniStyle;
  // YouTube's player may not get smaller than 200 × 200, so it has no strip.
  const miniStyle: MiniStyle = miniStyles.includes(wanted) ? wanted : "wide";
  const resize = (style: MiniStyle | null, then: () => void) => (style ? api.miniWindow(style) : api.fullWindow()).then(then, (e) => toast(errorText(e)));
  const enterMini = () =>
    resize(miniStyle, () => {
      setLook(null);
      setLayout("mini");
    });
  const leaveMini = () => resize(null, () => setLayout("normal"));
  const nextStyle = () => {
    const style = miniStyles[(miniStyles.indexOf(miniStyle) + 1) % miniStyles.length];
    resize(style, () => set("mini_style", style));
  };
  const toggleFocus = () => {
    setLook(null);
    setLayout(layout === "focus" ? "normal" : "focus");
  };
  useShortcut("focus", line && layout !== "mini" ? toggleFocus : null);
  useShortcut("mini", line ? (layout === "mini" ? leaveMini : enterMini) : null);
  const leave = useRef(() => {});
  leave.current = layout === "mini" ? leaveMini : toggleFocus;
  useEffect(() => {
    if (layout === "normal") return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && leave.current();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [layout]);
  const shrunk = useRef(false);
  shrunk.current = layout === "mini";
  useEffect(() => () => void (shrunk.current && api.fullWindow().catch(() => {})), []);

  // ---------- Lookup ----------

  const savedSet = useMemo(() => new Set(saved.map((w) => savedKey(w.lemma, w.reading))), [saved]);
  const here = useMemo(() => saved.filter((w) => w.examples.some((e) => e.sourceId === id)), [saved, id]);
  const flags = useMemo(() => here.flatMap((w) => w.examples.filter((e) => e.sourceId === id && e.atMs != null).map((e) => ({ at: e.atMs!, word: w.lemma }))), [here, id]);

  const openLookup = (idx: number, el: HTMLElement) => {
    if (!line) return;
    if (!look && list.current) listScroll.current = list.current.scrollTop;
    looked.current = el;
    const stop = settings.pause_on_lookup === "on" && playing;
    if (stop) ctl.current?.pause();
    setLook({ line, idx, resume: stop || !!look?.resume });
  };
  const closeLookup = useCallback(() => {
    setLook(null);
    looked.current?.focus();
    if (look?.resume) ctl.current?.play();
  }, [look, ctl]);
  useEffect(() => {
    if (!look) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && closeLookup();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [look, closeLookup]);

  const saveWord = async (lemma: string, reading: string, meaning: string) => {
    if (!look) return;
    // Saving again during an unsave's undo window keeps the word.
    const key = savedKey(lemma, reading);
    const pending = pendingUnsave.current.get(key);
    if (pending != null) {
      window.clearTimeout(pending);
      pendingUnsave.current.delete(key);
    }
    await api.saveWord(lemma, reading, meaning, look.line.id, doc ? null : look.line.startMs);
    setSaved(await api.savedWords());
    closeLookup();
    toast(doc ? `Đã lưu ${lemma} kèm câu này` : `Đã lưu ${lemma} kèm câu ở ${fmtTime(look.line.startMs)}`);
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
  const correctReading = async (reading: string) => {
    if (!look) return;
    await api.correctReading(look.line.id, look.idx, reading);
    await load();
    closeLookup();
    toast("Đã sửa cách đọc cho câu này");
  };

  // ---------- drawing ----------

  if (error)
    return (
      <main className="page">
        <Failed
          error={error}
          next={
            <a className="btn btn-quiet" href={href({ name: "home" })}>
              Về trang chủ
            </a>
          }
        />
      </main>
    );
  if (!data)
    return (
      <main className="page">
        <Loading>Đang mở bài…</Loading>
      </main>
    );

  const src = data.source;
  const back = (
    <a className="icon-btn" href={href({ name: "home" })} aria-label="Quay lại trang chủ" title="Quay lại trang chủ">
      <Icon name="back" />
    </a>
  );
  if (!line) return <NoLines src={src} back={back} player={<Player src={src} playback={playback} startMs={0} onCopy={load} />} onAdded={load} captions={captions} />;

  const duration = src.durationMs ?? lines[lines.length - 1].endMs;
  const result = heard.get(line.id);
  const secret = mode === "listen" && !heard.has(line.id);
  const masks = mode === "listen" && settings.hide_unheard === "on";
  const shown = lines.map((l, i) => ({ l, i })).filter(({ l }) => !query.trim() || matches(query, l.ja, l.words.map((w) => w.reading).join(""), l.vi?.text ?? ""));
  const noVi = lines.filter((l) => !l.vi).length;
  const isSaved = (w: Line["words"][number]) => isSavedWord(savedSet, w);

  const shift = (deltaMs: number) => {
    const offsetMs = Math.round((src.offsetMs + deltaMs) / 100) * 100;
    const d = offsetMs - src.offsetMs;
    setData({ ...data, source: { ...src, offsetMs }, lines: lines.map((l) => ({ ...l, startMs: l.startMs + d, endMs: l.endMs + d })) });
    api.setOffset(id, offsetMs).catch((e) => toast(errorText(e)));
  };
  const setLineVi = (vi: Line["vi"]) => setData({ ...data, lines: lines.map((l) => (l.id === line.id ? { ...l, vi } : l)) });

  const step = (name: string, icon: "prev" | "next" | "replay", key: "prev" | "next" | "replay", onClick: () => void, disabled = false) => (
    <button className="step" type="button" aria-label={name} title={name} disabled={disabled} onClick={onClick}>
      <Icon name={icon} />
      <Key of={key} />
    </button>
  );
  const place = `Câu ${cur + 1} / ${lines.length}`;
  const furigana = (
    <button className="chip" type="button" aria-label="Furigana" aria-pressed={furi} onClick={() => setFuri(!furi)}>
      Furigana <Key of="furigana" />
    </button>
  );
  const views = <Segmented label="Kiểu hiển thị" value={view} onChange={setView} options={VIEWS} />;
  const isMasked = (l: Line, i: number) => i >= cur && !heard.has(l.id) && (masks || (i === cur && secret));
  const offer = !translate.job.running && !captions.job.running;

  return (
    <main className={`study is-${layout}${layout === "mini" ? ` mini-${miniStyle}` : ""}${doc ? " study-doc" : ""}${furi ? "" : " furi-off"}${roles ? "" : " roles-off"}`}>
      {layout === "normal" && (
        <header className="study-bar" data-tauri-drag-region="deep">
          <div className="study-title">
            {back}
            <div>
              <h1 lang="ja">{src.title}</h1>
              <p className="muted" title={subsLabel(src)}>
                {place} · {KIND[kind].label}
                {line.page != null && ` · trang ${line.page}`}
              </p>
            </div>
          </div>
          <div className="tabs" role="tablist" aria-label="Chế độ học">
            {(doc ? DOC_MODES : MODES).map(([m, label]) => (
              <button key={m} className="tab" role="tab" type="button" aria-selected={mode === m} onClick={() => setMode(m)}>
                {label}
              </button>
            ))}
          </div>
          <div className="study-end">
            <button className="icon-btn" type="button" aria-label="Chế độ tập trung" title={`Chế độ tập trung (${keys.focus})`} onClick={toggleFocus}>
              <Icon name="focus" />
            </button>
            <button className="icon-btn" type="button" aria-label="Cửa sổ nhỏ" title={`Cửa sổ nhỏ (${keys.mini})`} onClick={enterMini}>
              <Icon name="mini" />
            </button>
          </div>
        </header>
      )}
      {layout === "focus" && (
        <header className="study-bar" data-tauri-drag-region="deep">
          <button className="icon-btn" type="button" aria-label="Thoát chế độ tập trung" title="Thoát chế độ tập trung (Esc)" onClick={toggleFocus}>
            <Icon name="down" />
          </button>
          <span />
          <div className="study-end">
            {furigana}
            {views}
          </div>
        </header>
      )}

      <div className={`study-left practising-${layout === "normal" ? mode : "watch"}`}>
        <div className="watch">{doc ? <DocPane src={src} lines={lines} cur={cur} onPick={onPick} /> : <Player src={src} playback={playback} startMs={line.startMs} onCopy={load} />}</div>
        {layout === "normal" && mode === "shadow" && <ShadowPanel line={line} waits={!doc && stops} onPlayOriginal={() => goTo(cur, true)} />}
        {layout === "normal" && mode === "listen" && <DictationPanel line={line} result={result ?? null} onChecked={(r) => setHeard((h) => new Map(h).set(line.id, r))} onReplay={() => goTo(cur, true)} />}
        {layout === "focus" && (
          <div className="focus-title">
            <h1 lang="ja">{src.title}</h1>
            <p className="muted">{place}</p>
          </div>
        )}
        {layout === "normal" && (
          <section className="stage" aria-label="Câu đang phát">
            {result && <DictationResult result={result} />}
            {secret ? (
              <div className="secret">
                <b>Câu này đang ẩn</b>
                <p className="muted">Chấm xong, chữ Nhật và bản dịch sẽ hiện ở đây.</p>
              </div>
            ) : (
              <>
                {!data.hasWords && <ModelOffer id="words" what="bộ tách từ để hiện furigana, màu ngữ pháp và tra từ" />}
                <StageLine line={line} roles={roles} isSaved={isSaved} active={look?.line.id === line.id ? look.idx : null} onWord={openLookup} />
                <Translation line={line} onChanged={setLineVi} />
              </>
            )}
            {mode === "loop" && <LoopPanel times={loops} round={round} onTimes={setLoops} />}
            {doc && voiceNote}
          </section>
        )}
      </div>

      {layout !== "normal" && (
        <NearLines
          label={layout === "focus" ? "Chế độ tập trung" : "Cửa sổ nhỏ"}
          lines={lines}
          cur={cur}
          around={layout === "focus" ? [1, 3] : miniStyle === "wide" ? [0, 2] : [0, 0]}
          view={view}
          isMasked={isMasked}
          onPick={onPick}
        />
      )}
      {layout === "normal" && (
        <aside className="side" aria-label="Khung học">
          <JobBar kind="captions" job={captions.job} onCancel={captions.cancel} />
          <JobBar kind="translate" job={translate.job} onCancel={translate.cancel} />
          {look && (
            <LookupColumn
              word={look.line.words[look.idx]}
              onClose={closeLookup}
              onSave={saveWord}
              onCorrectReading={correctReading}
              onMeaning={async (wordId, meaning) => {
                await api.setMeaning(wordId, meaning);
                setSaved(await api.savedWords());
                toast("Đã lưu nghĩa mới");
              }}
              onUnsave={(wordId) => {
                const w = saved.find((x) => x.id === wordId);
                closeLookup();
                if (w) unsave(w);
              }}
            />
          )}
          <div className="side-body" hidden={!!look}>
            <div className="tabs" role="tablist" aria-label="Nội dung khung học">
              <button className="tab" role="tab" type="button" aria-selected={tab === "subs"} onClick={() => setTab("subs")}>
                {doc ? "Câu trong bài" : "Phụ đề"}
              </button>
              <button className="tab" role="tab" type="button" aria-selected={tab === "saved"} onClick={() => setTab("saved")}>
                Từ đã lưu <span className="num">{here.length}</span>
              </button>
            </div>
            {tab === "saved" && (
              <SavedHere
                words={here}
                sourceId={id}
                onSeek={(l) =>
                  goTo(
                    lines.findIndex((x) => x.id === l),
                    false,
                  )
                }
                onUnsave={unsave}
                onChanged={(w) => setSaved((s) => s.map((x) => (x.id === w.id ? w : x)))}
              />
            )}
            <div className="side-subs" hidden={tab !== "subs"}>
              <div className="side-tools">
                {views}
                <label className="find">
                  <Icon name="search" />
                  <input type="search" aria-label="Tìm trong phụ đề" placeholder={doc ? "Tìm chữ trong bài" : "Tìm chữ trong phụ đề"} value={query} onChange={(e) => setQuery(e.target.value)} />
                </label>
              </div>
              {[captions.job.error, translate.job.error].map(
                (e, i) =>
                  e && (
                    <p key={i} className="field-err small" role="alert">
                      <Icon name="info" />
                      <span>{e}</span>
                    </p>
                  ),
              )}
              {offer && noVi > 0 && mtReady && (
                <div className="offer">
                  <span className="small">{noVi} câu chưa có tiếng Việt.</span>
                  <button className="btn btn-quiet sm" type="button" aria-label={`Dịch máy ${noVi} câu`} onClick={translate.start}>
                    <Icon name="translate" /> Dịch máy
                  </button>
                </div>
              )}
              {offer && noVi > 0 && mtReady === false && <ModelOffer id="translation" what="mô hình dịch máy để dịch các câu chưa có tiếng Việt" />}
              {offer && !doc && src.jaOrigin === "whisper" && (
                <div className="offer">
                  <span className="small">Phụ đề này do Fukikae tự nghe và tạo. Nếu còn sai nhiều hoặc lần trước bị dừng giữa chừng, bạn có thể tạo lại.</span>
                  <button className="btn btn-quiet sm" type="button" onClick={captions.start}>
                    <Icon name="wave" /> Tạo lại
                  </button>
                </div>
              )}
              {lines.some((l) => l.vi?.machine) && view !== "jp" && (
                <p className="mt-note small muted">
                  <span className="mt-flag">Dịch máy</span> Bản Việt do máy dịch, nên đọc để hiểu ý.
                  {offer && mtReady && (
                    <button className="btn btn-quiet sm" type="button" title="Câu bạn đã tự sửa vẫn giữ nguyên" onClick={translate.again}>
                      Dịch lại
                    </button>
                  )}
                </p>
              )}
              <LineList lines={shown} cur={cur} hidden={!!look || tab !== "subs"} isMasked={(l, i) => masks && isMasked(l, i)} list={list} scroll={listScroll} view={view} doc={doc} saved={savedSet} onPick={onPick} />
              {shown.length === 0 && <p className="nothing">Không có câu nào chứa chữ này. Thử tìm bằng kana hoặc tiếng Việt.</p>}
            </div>
          </div>
        </aside>
      )}

      <footer className="transport">
        {layout === "normal" && (
          <div className="transport-start">
            {furigana}
            <button className="chip" type="button" aria-pressed={roles} onClick={() => setRoles(!roles)}>
              Ngữ pháp
            </button>
          </div>
        )}
        <div className="transport-mid">
          <div className="steps">
            {(layout !== "mini" || doc) && step("Nghe lại câu", "replay", "replay", () => goTo(cur, true))}
            {step("Câu trước", "prev", "prev", () => goTo(cur - 1, goOn), cur === 0)}
            {!doc && (
              <button className="play" type="button" aria-label={playing ? "Dừng" : "Phát"} title={playing ? "Dừng" : "Phát"} onClick={toggle}>
                <Icon name={playing ? "pause" : "play"} />
              </button>
            )}
            {step("Câu sau", "next", "next", () => goTo(cur + 1, goOn), cur === lines.length - 1)}
            {layout === "mini" && (
              <>
                <button className="icon-btn" type="button" aria-label={`Đổi kiểu, đang là ${MINI[miniStyle]}`} title="Đổi kiểu cửa sổ nhỏ" onClick={nextStyle}>
                  <Icon name="mini" />
                </button>
                <button className="icon-btn" type="button" aria-label="Mở cửa sổ lớn" title={`Mở cửa sổ lớn (${keys.mini})`} onClick={leaveMini}>
                  <Icon name="full" />
                </button>
              </>
            )}
            {!doc && layout !== "mini" && (
              <button className="icon-btn" type="button" aria-label="Toàn màn hình" title="Toàn màn hình" onClick={() => ctl.current?.fullscreen()}>
                <Icon name="full" />
              </button>
            )}
          </div>
          {!doc && !(layout === "mini" && miniStyle === "strip") && <Timeline clock={clock} duration={duration} flags={flags} onJump={jump} />}
        </div>
        {layout === "normal" && (
          <div className="transport-end">
            {!doc && (
              <>
                <span className="offset" role="group" aria-label="Lệch phụ đề">
                  <span className="muted small">Lệch</span>
                  <button className="icon-btn sm" type="button" aria-label="Phụ đề sớm hơn 0,1 giây" title="Phụ đề sớm hơn 0,1 giây" onClick={() => shift(-100)}>
                    <Icon name="minus" />
                  </button>
                  <output className="num">
                    {src.offsetMs > 0 ? "+" : ""}
                    {(src.offsetMs / 1000).toFixed(1).replace(".", ",")} s
                  </output>
                  <button className="icon-btn sm" type="button" aria-label="Phụ đề muộn hơn 0,1 giây" title="Phụ đề muộn hơn 0,1 giây" onClick={() => shift(100)}>
                    <Icon name="plus" />
                  </button>
                </span>
                <Select label="Tốc độ" value={String(speed)} onChange={(v) => setSpeed(Number(v))} options={[...new Set([...SPEEDS, speed])].sort((a, b) => a - b).map((s) => [String(s), speedText(s)])} />
              </>
            )}
          </div>
        )}
      </footer>
    </main>
  );
}
