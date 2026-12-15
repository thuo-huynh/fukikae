// Shadowing and Dictation panels under the current Line (spec 5.9, 5.10).
import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorText, inTauri, mediaUrl } from "../api";
import { Icon } from "../Icons";
import type { Dictation as Result, Line, Recording } from "../types";
import { typing, useToast } from "../ui";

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

function Wave({ values, label, color }: { values: number[]; label: string; color: string }) {
  return (
    <div className="wave">
      <span>{label}</span>
      <svg viewBox={`0 0 ${values.length * 3} 28`} preserveAspectRatio="none" aria-hidden="true">
        {values.map((v, i) => (
          <rect key={i} x={i * 3} y={14 - Math.max(1, v * 13)} width="2" height={Math.max(2, v * 26)} rx="1" fill={color} />
        ))}
      </svg>
    </div>
  );
}

const micDenied =
  "Không dùng được micro. Mở Settings của Windows → Privacy & security → Microphone, bật quyền micro cho ứng dụng máy tính, rồi thử lại.";

export function ShadowPanel({ line, onPlayOriginal, canPlayOriginal }: { line: Line; onPlayOriginal: () => void; canPlayOriginal: boolean }) {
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

  // S starts and stops recording.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (typing(e) || e.metaKey || e.ctrlKey || e.altKey || e.key.toLowerCase() !== "s") return;
      e.preventDefault();
      toggle();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [toggle]);
  useEffect(() => () => rec.current?.stop(), []);

  return (
    <section className="mode-panel" aria-live="polite">
      <div className="shadow-row">
        <button className={`rec${recording ? " on" : ""}`} type="button" aria-pressed={recording} aria-label={recording ? "Dừng ghi âm (S)" : "Ghi âm (S)"} onClick={toggle}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            {recording ? <rect x="7" y="7" width="10" height="10" rx="2" fill="currentColor" /> : <><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" /></>}
          </svg>
        </button>
        <div className="waves">{wave ? <Wave values={wave} label="Bạn" color="var(--wave-you)" /> : <span className="muted small">{recording ? "Đang ghi… bấm S để dừng" : "Nghe câu gốc, rồi bấm S và nói theo."}</span>}</div>
        <div className="shadow-actions">
          <button className="btn btn-quiet sm" type="button" onClick={onPlayOriginal} disabled={!canPlayOriginal}>
            <Icon name="speaker" />
            Nghe gốc
          </button>
          <button className="btn btn-quiet sm" type="button" onClick={() => recs[0] && play(recs[0])} disabled={!recs[0]}>
            <Icon name="mic" />
            Nghe lại mình
          </button>
        </div>
      </div>
      {recs.length > 1 && (
        <p className="mode-hint">
          Bản ghi trước:{" "}
          {recs.slice(1).map((r, i) => (
            <button key={r.id} className="link-btn" type="button" onClick={() => play(r)}>
              lần {i + 2}
            </button>
          ))}
        </p>
      )}
      {err && (
        <p className="field-err" role="alert">
          <Icon name="info" />
          <span>{err}</span>
        </p>
      )}
      {!inTauri && <p className="mode-hint">Bản xem thử trên trình duyệt không lưu bản ghi.</p>}
    </section>
  );
}

export function DictationPanel({ line, onChecked }: { line: Line; onChecked: (r: Result) => void }) {
  const [typed, setTyped] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setTyped("");
    setResult(null);
    input.current?.focus();
  }, [line.id]);
  return (
    <section className="mode-panel" aria-live="polite">
      <form
        className="dict"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const r = await api.dictation(line.id, typed);
            setResult(r);
            onChecked(r);
          } catch (x) {
            setErr(errorText(x));
          }
        }}
      >
        <label className="sr-only" htmlFor="dict-in">
          Câu bạn nghe được
        </label>
        <input ref={input} id="dict-in" lang="ja" autoComplete="off" placeholder="Gõ câu vừa nghe: kana, romaji hay kanji đều được" value={typed} onChange={(e) => setTyped(e.target.value)} />
        <button className="btn btn-primary" type="submit">
          Kiểm tra
        </button>
      </form>
      {result && (
        <p className="dict-result" lang="ja">
          {result.chunks.map((c, i) => (
            <span key={i} className={c.ok ? "ok" : "miss"} title={c.reading}>
              {c.surface}
            </span>
          ))}
          <span className="dict-score">
            Đúng {result.correct}/{result.total} cụm
          </span>
        </p>
      )}
      {err && (
        <p className="field-err" role="alert">
          <Icon name="info" />
          <span>{err}</span>
        </p>
      )}
      <p className="mode-hint">Câu tiếng Nhật được ẩn cho tới khi bạn kiểm tra. R nghe lại, D sang câu sau.</p>
    </section>
  );
}
