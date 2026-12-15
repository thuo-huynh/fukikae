import { useEffect, useRef, useState } from "react";
import { api, errorText, onEvent } from "../api";
import { Icon } from "../Icons";
import { fmtTime } from "../lib";
import { href } from "../ui";
import type { ModelInfo } from "../types";

export type JobKind = "captions" | "translate";

export interface JobState {
  running: boolean;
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
      sourceId: number;
      done: number;
      total: number;
    }>("job-progress", (p) => {
      if (p.kind !== kind || p.sourceId !== sourceId) return;
      setJob({ running: true, done: p.done, total: p.total, error: null });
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

  const start = async () => {
    setJob({ running: true, done: 0, total: 0, error: null });
    try {
      await (kind === "captions" ? api.makeCaptions(sourceId) : api.translateSource(sourceId));
    } catch (e) {
      setJob({ running: false, done: 0, total: 0, error: errorText(e) });
    }
  };
  const cancel = () => api.cancelJob(kind, sourceId).catch(() => {});
  return { job, start, cancel };
}

/** Whether a Model is downloaded, refreshed when a download finishes. */
export function useModelReady(id: ModelInfo["id"]): boolean | null {
  const [ready, setReady] = useState<boolean | null>(null);
  useEffect(() => {
    const check = () =>
      api.models().then(
        (ms) => setReady(ms.find((m) => m.id === id)?.state === "ready"),
        () => setReady(false),
      );
    check();
    return onEvent("model-done", check);
  }, [id]);
  return ready;
}

/** One line of progress with a cancel button, for the side panel. */
export function JobBar({ kind, job, onCancel }: { kind: JobKind; job: JobState; onCancel: () => void }) {
  if (!job.running) return null;
  const pct = job.total ? Math.min(100, (job.done / job.total) * 100) : 0;
  const text =
    kind === "captions"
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
      <button className="btn btn-quiet sm" type="button" onClick={onCancel}>
        Dừng
      </button>
    </div>
  );
}

/** Says a Model is needed, with the way to Settings. */
export function NeedModel({ what }: { what: string }) {
  return (
    <p className="muted small need-model">
      <Icon name="chip" />
      <span>
        Cần tải {what} trước. <a href={href({ name: "settings" })}>Mở Cài đặt</a>
      </span>
    </p>
  );
}
