// Shadowing and Dictation panels under the current Line (spec 5.9, 5.10).
import { Key, useShortcut } from "../shortcuts";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorText, inTauri, mediaUrl } from "../api";
import { Icon } from "../Icons";
import type { Dictation as Result, Line, Recording } from "../types";
import { useToast } from "../ui";

/** Peaks of an audio blob, for a small waveform. */
async function peaks(blob: Blob, n = 120): Promise<number[]> {
  const ctx = new AudioContext();
  try {
    const buf = await ctx.decodeAudioData(await blob.arrayBuffer());
    const data = buf.getChannelData(0);
    const step = Math.max(1, Math.floor(data.length / n));
    const out: number[] = [];
    for (let i = 0; i < n; i++) {
      let m = 0;
      for (let j = i * step; j < Math.min(data.length, (i + 1) * step); j++) m = Math.max(m, Math.abs(data[j]));
      out.push(m);
    }
    const top = Math.max(...out, 0.01);
    return out.map((v) => v / top);
  } finally {
    ctx.close().catch(() => {});
  }
}

function Wave({ values }: { values: number[] }) {
  return (
    <svg className="wave" viewBox={`0 0 ${values.length * 3} 28`} preserveAspectRatio="none" aria-hidden="true">
      {values.map((v, i) => (
        <rect key={i} x={i * 3} y={14 - Math.max(1, v * 13)} width="2" height={Math.max(2, v * 26)} rx="1" />
      ))}
    </svg>
  );
}

const micDenied =
  "Không dùng được micro. Mở Settings của Windows → Privacy & security → Microphone, bật quyền micro cho ứng dụng máy tính, rồi thử lại.";

export function ShadowPanel({ line, waits, onPlayOriginal }: { line: Line; waits: boolean; onPlayOriginal: () => void }) {
  const toast = useToast();
  const [recs, setRecs] = useState<Recording[]>([]);
  const [recording, setRecording] = useState(false);
  const [wave, setWave] = useState<number[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setWave(null);
    setErr(null);
    api.recordings(line.id).then(setRecs, () => setRecs([]));
  }, [line.id]);

  const play = useCallback((r: Recording) => {
    audio.current?.pause();
    audio.current = new Audio(mediaUrl(r.path));
    audio.current.play().catch(() => toast("Không phát được bản ghi này."));
  }, [toast]);

  const toggle = useCallback(async () => {
    if (rec.current) {
      rec.current.stop();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      const r = new MediaRecorder(stream, { mimeType: "audio/webm" });
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        rec.current = null;
        setRecording(false);
        const blob = new Blob(chunks, { type: "audio/webm" });
        peaks(blob).then(setWave, () => {});
        try {
          const saved = await api.saveRecording(line.id, Array.from(new Uint8Array(await blob.arrayBuffer())));
          setRecs((old) => [saved, ...old].slice(0, 3));
        } catch (e) {
          toast(errorText(e));
        }
      };
      rec.current = r;
      r.start();
      setRecording(true);
      setErr(null);
    } catch {
      setErr(micDenied);
    }
  }, [line.id, toast]);

  useShortcut("record", toggle);
  useEffect(() => () => rec.current?.stop(), []);

  return (
    <section className="practice" aria-label="Shadowing">
      <div>
        <h2>Nói theo câu này</h2>
        <p className="muted">{waits ? "Video tự dừng sau mỗi câu để tới lượt bạn." : "Nghe câu gốc, rồi nói theo."}</p>
      </div>
      <div className="lane">
        <b>Gốc</b>
        <button className="btn btn-quiet sm" type="button" aria-label="Nghe câu gốc" onClick={onPlayOriginal}>
          <Icon name="play" />
          Nghe
        </button>
      </div>
      <div className="lane">
        <b>Bạn</b>
        <span className="acts">
          {recs.length === 0 && <span className="muted small">Chưa có bản ghi cho câu này.</span>}
          {recs.map((r, i) => (
            <button key={r.id} className="btn btn-quiet sm" type="button" aria-label={i ? `Nghe bản ghi trước ${i}` : "Nghe bản ghi mới nhất"} onClick={() => play(r)}>
              <Icon name="play" />
              {i ? `Trước ${i}` : "Mới nhất"}
            </button>
          ))}
        </span>
      </div>
      {wave && !recording && <Wave values={wave} />}
      <div className="acts">
        <button className={`btn btn-primary rec${recording ? " on" : ""}`} type="button" aria-pressed={recording} onClick={toggle}>
          <Icon name="mic" />
          {recording ? "Dừng ghi" : "Ghi âm"} <Key of="record" />
        </button>
      </div>
      <p className="sr-only" role="status">
        {recording ? "Đang ghi âm" : ""}
      </p>
      {err && (
        <p className="field-err" role="alert">
          <Icon name="info" />
          <span>{err}</span>
        </p>
      )}
      {!inTauri && <p className="muted small">Bản xem thử trên trình duyệt không lưu bản ghi.</p>}
    </section>
  );
}

export function DictationPanel({ line, result, onChecked, onReplay }: { line: Line; result: Result | null; onChecked: (r: Result) => void; onReplay: () => void }) {
  const [typed, setTyped] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    setTyped("");
    setErr(null);
    input.current?.focus({ preventScroll: true });
  }, [line.id]);
  const check = () => api.dictation(line.id, typed).then(onChecked, (e) => setErr(errorText(e)));
  return (
    <section className="practice" aria-label="Luyện nghe">
      <div>
        <h2>Nghe rồi gõ lại</h2>
        <p className="muted">Gõ bằng kana, romaji hay kanji đều được, app chấm theo cách đọc.</p>
      </div>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          check();
        }}
      >
        <label className="stack-label">
          Bạn nghe được gì?
          <textarea
            ref={input}
            className="field"
            lang="ja"
            rows={2}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => {
              // Enter while an input method is choosing kanji belongs to the input method.
              if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              check();
            }}
          />
        </label>
        <div className="acts">
          <button className="btn btn-primary" type="submit">
            <Icon name="check" />
            {result ? "Chấm lại" : "Chấm câu này"}
          </button>
          <button className="btn btn-quiet" type="button" onClick={onReplay}>
            <Icon name="replay" />
            Nghe lại
          </button>
        </div>
      </form>
      {err && (
        <p className="field-err" role="alert">
          <Icon name="info" />
          <span>{err}</span>
        </p>
      )}
    </section>
  );
}

/** How the typed Line compares with the real one, in place of the plain Line. */
export function DictationResult({ result }: { result: Result }) {
  return (
    <div className="dictated" role="status">
      <p>
        <b>
          {result.correct}/{result.total}
        </b>{" "}
        <span className="muted">phần nghe đúng</span>
      </p>
      <p lang="ja" className="dictated-line">
        {result.chunks.map((c, i) => (
          <span key={i} className={c.ok ? undefined : "miss"} title={c.reading}>
            {c.surface}
            {!c.ok && <span className="sr-only"> (sai)</span>}
          </span>
        ))}
      </p>
    </div>
  );
}

/** How often the current Line plays before going on. */
export function LoopPanel({ times, round, onTimes }: { times: number; round: number; onTimes: (n: number) => void }) {
  return (
    <div className="loop">
      <b>Lặp câu này</b>
      <span className="stepper">
        <button className="icon-btn sm" type="button" aria-label="Bớt một lần" disabled={times <= 1} onClick={() => onTimes(times - 1)}>
          <Icon name="minus" />
        </button>
        <output className="num">{times} lần</output>
        <button className="icon-btn sm" type="button" aria-label="Thêm một lần" disabled={times >= 10} onClick={() => onTimes(times + 1)}>
          <Icon name="plus" />
        </button>
      </span>
      <span className="rounds" aria-hidden="true">
        {Array.from({ length: times }, (_, i) => (
          <i key={i} className={i < round ? "on" : undefined} />
        ))}
      </span>
      <span className="muted small">Đủ số lần sẽ tự sang câu sau</span>
    </div>
  );
}
