import { useEffect, useRef, useState } from "react";
import { api, errorText, onEvent } from "../api";
import { Icon } from "../Icons";
import { fmtTime, formatBytes } from "../lib";
import type { ModelInfo } from "../types";
import { useAutoDownload } from "./Models";

export type JobKind = "captions" | "translate" | "convert";

export interface JobState {
  running: boolean;
  /** "audio" while a YouTube audio stream downloads. */
  phase?: string;
  done: number;
  total: number;
  error: string | null;
}

/**
 * Follows the background Job of `kind` for a Source. `onLines` runs (at most
 * every 1.5 s) while new Lines or translations arrive, and once at the end.
 */
export function useJob(kind: JobKind, sourceId: number, onLines: () => void) {
  const [job, setJob] = useState<JobState>({
    running: false,
    done: 0,
    total: 0,
    error: null,
  });
  const last = useRef(0);
  const cb = useRef(onLines);
  cb.current = onLines;
  useEffect(() => {
    const offP = onEvent<{
      kind: string;
      phase: string;
      sourceId: number;
      done: number;
      total: number;
    }>("job-progress", (p) => {
      if (p.kind !== kind || p.sourceId !== sourceId) return;
      setJob({ running: true, phase: p.phase, done: p.done, total: p.total, error: null });
      if (Date.now() - last.current > 1500) {
        last.current = Date.now();
        cb.current();
      }
    });
    const offD = onEvent<{
      kind: string;
      sourceId: number;
      error: string | null;
    }>("job-done", (d) => {
      if (d.kind !== kind || d.sourceId !== sourceId) return;
      setJob((j) => ({ ...j, running: false, error: d.error }));
      cb.current();
    });
    return () => {
      offP();
      offD();
    };
  }, [kind, sourceId]);

  const run = async (ask: () => Promise<void>) => {
    setJob({ running: true, done: 0, total: 0, error: null });
    try {
      await ask();
    } catch (e) {
      setJob({ running: false, done: 0, total: 0, error: errorText(e) });
    }
  };
  const start = () => run(() => ({ captions: api.makeCaptions, translate: (id: number) => api.translateSource(id, false), convert: api.convertVideo })[kind](sourceId));
  /** Machine translation only: does the Lines a machine translated before once more. */
  const again = () => run(() => api.translateSource(sourceId, true));
  const cancel = () => api.cancelJob(kind, sourceId).catch(() => {});
  return { job, start, again, cancel };
}

/** Something not on the list has nothing to download on this system. */
const isReady = (ms: ModelInfo[], id: ModelInfo["id"]) => (ms.find((m) => m.id === id)?.state ?? "ready") === "ready";

/** Resolves once `id` is downloaded: true, or false when `signal` gave up waiting. */
export async function untilReady(id: ModelInfo["id"], signal: AbortSignal): Promise<boolean> {
  const check = async () => isReady(await api.models(), id);
  return new Promise((done, failed) => {
    const off = onEvent("model-done", () => void look());
    const end = (ready: boolean) => {
      off();
      done(ready);
    };
    const look = () => check().then((ready) => ready && end(true), failed);
    signal.addEventListener("abort", () => end(false));
    void look();
  });
}

/** Whether a Model, or the one that can stand in for it, is downloaded. Refreshed when a download finishes. */
export function useModelReady(id: ModelInfo["id"], or?: ModelInfo["id"]): boolean | null {
  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => {
    const check = () =>
      api.models().then(
        (ms) => setReady(isReady(ms, id) || ms.some((m) => m.id === or && m.state === "ready")),
        () => setReady(false),
      );
    check();
    return onEvent("model-done", check);
  }, [id, or]);
  return ready;
}

const JOB: Record<JobKind, string> = { captions: "tạo phụ đề", translate: "dịch máy", convert: "chuyển video" };

/** One line of progress with a cancel button, for the side panel. */
export function JobBar({ kind, job, onCancel }: { kind: JobKind; job: JobState; onCancel: () => void }) {
  if (!job.running) return null;
  const pct = job.total ? Math.min(100, (job.done / job.total) * 100) : 0;
  const text =
    kind === "convert"
      ? `Đang chuyển video sang định dạng phát được · ${Math.floor(pct)}%`
      : kind === "captions" && job.phase === "audio"
      ? `Đang lấy âm thanh từ YouTube · ${Math.floor(pct)}%`
      : kind === "captions"
      ? job.total
        ? `Đang tạo phụ đề · ${fmtTime(job.done)} / ${fmtTime(job.total)}`
        : "Đang đọc âm thanh của video…"
      : job.total
        ? `Đang dịch máy · ${job.done} / ${job.total} câu`
        : "Đang tải mô hình dịch…";
  return (
    <div className="job-bar" role="status">
      <div className="job-text">
        <span className="small">{text}</span>
        <span className="meter" aria-hidden="true">
          <span style={{ width: `${pct}%` }} />
        </span>
      </div>
      <button className="btn btn-quiet sm" type="button" aria-label={`Dừng ${JOB[kind]}`} onClick={onCancel}>
        Dừng
      </button>
    </div>
  );
}

/**
 * Offers to download a missing Model once; when it is ready the screen carries on by
 * itself (the caller starts its Job when `useModelReady` turns true).
 */
export function ModelOffer({ id, what, also }: { id: ModelInfo["id"]; what: string; also?: ModelInfo["id"] }) {
  const [info, setInfo] = useState<ModelInfo | null>(null);
  const [extra, setExtra] = useState<ModelInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const auto = useAutoDownload();
  useEffect(() => {
    api.models().then((ms) => {
      setInfo(ms.find((m) => m.id === id) ?? null);
      setExtra(ms.find((m) => m.id === also && m.state !== "ready") ?? null);
    }, () => {});
    const offP = onEvent<{ id: string; done: number }>("model-progress", (p) => {
      if (p.id !== id) return;
      setBusy(true);
      setInfo((m) => (m ? { ...m, done: p.done } : m));
    });
    const offD = onEvent<{ id: string; error: string | null }>("model-done", (d) => {
      if (d.id !== id) return;
      setBusy(false);
      setError(d.error);
    });
    return () => {
      offP();
      offD();
    };
  }, [id, also]);
  if (!info || info.state === "ready") return null;
  const downloading = busy || (auto?.state === "downloading" && auto.id === id);
  // The app fetches it by itself after the Model it is on now; the button skips the queue.
  const queued = !downloading && !info.held && auto?.state === "downloading";
  const pct = info.size ? Math.min(100, (info.done / info.size) * 100) : 0;
  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      await api.modelDownload(id);
      // The next step (machine translation) downloads alongside, so the whole run needs one click.
      if (extra) await api.modelDownload(extra.id);
    } catch (e) {
      setBusy(false);
      setError(errorText(e));
    }
  };
  return (
    <div className="model-offer">
      <p className="small">
        <Icon name="chip" /> Cần {what} ({formatBytes(info.size)})
        {extra ? ` và mô hình dịch máy (${formatBytes(extra.size)})` : ""}, chỉ tải một lần.
        {queued ? " App đang tự tải, sắp tới lượt." : ""}
      </p>
      {downloading ? (
        <div className="job-text">
          <span className="small muted">
            Đang tải {formatBytes(info.done)} / {formatBytes(info.size)}. Xong sẽ tự chạy tiếp.
          </span>
          <span className="meter" aria-hidden="true">
            <span style={{ width: `${pct}%` }} />
          </span>
        </div>
      ) : (
        <button className="btn btn-primary sm" type="button" onClick={start}>
          {queued ? "Tải ngay" : info.state === "partial" ? "Tải tiếp và chạy" : "Tải về và chạy"}
        </button>
      )}
      {error && <p className="field-err small">{error}</p>}
    </div>
  );
}
