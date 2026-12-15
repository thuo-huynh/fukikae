import { useCallback, useEffect, useState } from "react";
import { api, errorText, inTauri, onEvent } from "../api";
import { Icon, type IconName } from "../Icons";
import { formatBytes } from "../lib";
import type { ModelInfo } from "../types";
import { Confirm, useToast } from "../ui";

const LOOK: Record<ModelInfo["id"], { icon: IconName; tone: string }> = {
  speech: { icon: "wave", tone: "k-ear" },
  translation: { icon: "translate", tone: "k-tr" },
  voice: { icon: "voice", tone: "k-voice" },
};

/** Settings, "Từ điển và mô hình": download, pause, resume and remove each Model. */
export function ModelRows() {
  const toast = useToast();
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [running, setRunning] = useState<Set<string>>(new Set());
  const [removing, setRemoving] = useState<ModelInfo | null>(null);
  const reload = useCallback(() => api.models().then(setModels, () => {}), []);

  useEffect(() => {
    reload();
    const offProgress = onEvent<{ id: string; done: number }>("model-progress", ({ id, done }) => {
      setRunning((s) => (s.has(id) ? s : new Set(s).add(id)));
      setModels((ms) => ms.map((m) => (m.id === id ? { ...m, done, state: "partial" } : m)));
    });
    const offDone = onEvent<{ id: string; error: string | null }>("model-done", ({ id, error }) => {
      setRunning((s) => {
        const n = new Set(s);
        n.delete(id);
        return n;
      });
      if (error) toast(error);
      reload();
    });
    return () => {
      offProgress();
      offDone();
    };
  }, [reload, toast]);

  const start = async (m: ModelInfo) => {
    if (!inTauri) return toast("Chỉ tải được trong app Fukikae");
    setRunning((s) => new Set(s).add(m.id));
    try {
      await api.modelDownload(m.id);
    } catch (e) {
      toast(errorText(e));
    }
  };
  const pause = (m: ModelInfo) => api.modelPause(m.id).catch((e) => toast(errorText(e)));
  const remove = async (m: ModelInfo) => {
    setRemoving(null);
    try {
      await api.modelRemove(m.id);
      toast(`Đã xoá ${m.name}`);
    } catch (e) {
      toast(errorText(e));
    }
    reload();
  };

  return (
    <>
      {models.map((m) => {
        const busy = running.has(m.id);
        const pct = m.size ? Math.min(100, (m.done / m.size) * 100) : 0;
        return (
          <li key={m.id}>
            <span className={`src-ico ${LOOK[m.id].tone}`}>
              <Icon name={LOOK[m.id].icon} />
            </span>
            <div className="model-text">
              <b>{m.name}</b>
              <span className="muted small">{m.purpose}</span>
              {(busy || m.state === "partial") && (
                <span className="dl small muted">
                  <span className="meter" role="progressbar" aria-label={`Đã tải ${m.name}`} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
                    <span style={{ width: `${pct}%` }} />
                  </span>
                  {formatBytes(m.done)} / {formatBytes(m.size)}
                </span>
              )}
            </div>
            {m.state === "ready" ? (
              <span className="state ok-state">
                <Icon name="check" /> Sẵn sàng · {formatBytes(m.size)}
              </span>
            ) : busy ? (
              <span className="state busy-state">Đang tải {Math.floor(pct)}%</span>
            ) : (
              <span className="state off-state">{m.state === "partial" ? "Tạm dừng" : formatBytes(m.size)}</span>
            )}
            {m.state === "ready" ? (
              <button className="btn btn-quiet sm" type="button" onClick={() => setRemoving(m)}>
                Xoá
              </button>
            ) : busy ? (
              <button className="btn btn-quiet sm" type="button" onClick={() => pause(m)}>
                Tạm dừng
              </button>
            ) : (
              <button className="btn btn-primary sm" type="button" onClick={() => start(m)}>
                {m.state === "partial" ? "Tải tiếp" : "Tải về"}
              </button>
            )}
          </li>
        );
      })}
      {removing && (
        <Confirm
          title={`Xoá ${removing.name}?`}
          body={`Giải phóng ${formatBytes(removing.size)}. Các tính năng dùng mô hình này sẽ tắt cho tới khi bạn tải lại.`}
          yes="Xoá mô hình"
          no="Giữ lại"
          onYes={() => remove(removing)}
          onNo={() => setRemoving(null)}
        />
      )}
    </>
  );
}
