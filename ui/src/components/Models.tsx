import { useCallback, useEffect, useState } from "react";
import { api, errorText, inTauri, onEvent } from "../api";
import { Icon, type IconName } from "../Icons";
import { formatBytes } from "../lib";
import type { AutoDownload, ModelInfo } from "../types";
import { Confirm, useToast } from "../ui";

const LOOK: Record<ModelInfo["id"], { icon: IconName; title: string }> = {
  words: { icon: "text", title: "Tách từ và furigana" },
  dictionary: { icon: "book", title: "Từ điển JMdict và Hán Việt" },
  ytdlp: { icon: "yt", title: "Phụ đề YouTube" },
  pdf: { icon: "doc", title: "Đọc file PDF" },
  ffmpeg: { icon: "film", title: "Mở video trên máy" },
  speech: { icon: "wave", title: "Tạo phụ đề tiếng Nhật" },
  "speech-best": { icon: "wave", title: "Phụ đề chính xác hơn (tuỳ chọn)" },
  translation: { icon: "translate", title: "Dịch sang tiếng Việt" },
  "translation-best": { icon: "translate", title: "Dịch hay nhất (tuỳ chọn)" },
  voice: { icon: "voice", title: "Đọc to bằng giọng Nhật" },
};

const PART: Record<ModelInfo["id"], string> = { words: "bộ tách từ", dictionary: "từ điển", ytdlp: "phần lấy phụ đề YouTube", pdf: "bộ đọc PDF", ffmpeg: "bộ xử lý video", speech: "phần tạo phụ đề", "speech-best": "phần tạo phụ đề chính xác hơn", translation: "phần dịch máy", "translation-best": "phần dịch hay nhất", voice: "giọng đọc" };

/** Where the automatic download of the Models stands. */
export function useAutoDownload(): AutoDownload | null {
  const [auto, setAuto] = useState<AutoDownload | null>(null);
  useEffect(() => {
    // Listen first, then ask, so no change falls between the two.
    const off = onEvent<AutoDownload>("model-auto", setAuto);
    api.modelAuto().then(setAuto, () => {});
    return off;
  }, []);
  return auto;
}

/** Slim bar above every screen while the Parts and Models download by themselves (ADR 0010). */
export function AutoDownloadBar() {
  const auto = useAutoDownload();
  const toast = useToast();
  if (!auto || auto.state === "idle") return null;
  const { state, id, done, total } = auto;
  const run = (f: () => Promise<void>) => f().catch((e) => toast(errorText(e)));
  const going = state === "downloading" || state === "waitingNetwork";
  const text =
    state === "downloading"
      ? `Đang tải ${id ? PART[id] : "các phần còn thiếu"}. Phần nào chưa xong app sẽ báo, các phần khác vẫn dùng được.`
      : state === "waitingNetwork"
        ? "Mất kết nối. App sẽ tự tải tiếp khi có mạng."
        : state === "noSpace"
          ? `Ổ đĩa sắp đầy. Dọn thêm ${formatBytes(auto.shortBy)} để tải các phần còn thiếu.`
          : state === "paused"
            ? "Đã tạm dừng tải. Các phần chưa tải xong sẽ chưa dùng được."
            : (auto.error ?? "Không tải được các phần còn thiếu.");
  return (
    <div className={`auto-bar${state === "noSpace" || state === "failed" ? " warn" : ""}`} role="status">
      <Icon name={state === "downloading" || state === "paused" ? "chip" : "info"} />
      <span className="small auto-text">{text}</span>
      <span className="meter" role="progressbar" aria-label="Đã tải" aria-valuenow={total ? Math.round((done / total) * 100) : 0} aria-valuemin={0} aria-valuemax={100}>
        <span style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </span>
      <span className="small muted auto-bytes">
        {formatBytes(done)} / {formatBytes(total)}
      </span>
      {going ? (
        <button className="btn btn-quiet sm" type="button" onClick={() => run(api.modelAutoPause)}>
          Tạm dừng
        </button>
      ) : (
        <button className="btn btn-quiet sm" type="button" onClick={() => run(api.modelAutoResume)}>
          {state === "noSpace" ? "Thử lại" : "Tải tiếp"}
        </button>
      )}
    </div>
  );
}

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
          <div className="model" key={m.id}>
            <Icon name={LOOK[m.id].icon} />
            <div className="what">
              <b>{LOOK[m.id].title}</b>
              <p className="muted small">
                {m.purpose} {m.name}, {formatBytes(m.size)}.
              </p>
              {(busy || m.state === "partial") && (
                <span className="meter" role="progressbar" aria-label={`Đã tải ${m.name}`} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
                  <span style={{ width: `${pct}%` }} />
                </span>
              )}
            </div>
            {m.state === "ready" ? (
              <span className="ready">
                <Icon name="check" /> Sẵn sàng
              </span>
            ) : busy || m.state === "partial" ? (
              <span className="num">
                {busy ? "Đang tải" : "Tạm dừng"} {formatBytes(m.done)} / {formatBytes(m.size)}
              </span>
            ) : null}
            {m.state === "ready" ? (
              !m.part && (
                <button className="btn btn-quiet" type="button" onClick={() => setRemoving(m)}>
                  Xoá
                </button>
              )
            ) : m.part && busy ? null : busy ? (
              <button className="btn btn-quiet" type="button" onClick={() => pause(m)}>
                Tạm dừng
              </button>
            ) : (
              <button className="btn btn-primary" type="button" onClick={() => start(m)}>
                {m.state === "partial" ? "Tải tiếp" : "Tải về"}
              </button>
            )}
          </div>
        );
      })}
      {removing && (
        <Confirm
          title={`Xoá ${removing.name}?`}
          body={`Giải phóng ${formatBytes(removing.size)}. Các tính năng dùng mô hình này sẽ tắt cho tới khi bạn tải lại. App sẽ không tự tải lại.`}
          yes="Xoá mô hình"
          no="Giữ lại"
          onYes={() => remove(removing)}
          onNo={() => setRemoving(null)}
        />
      )}
    </>
  );
}
