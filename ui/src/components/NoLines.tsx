import { useState, type ReactNode } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { api, errorText, inTauri } from "../api";
import { SUBTITLE_EXTS } from "../exts";
import { Icon } from "../Icons";
import { KIND } from "../library";
import type { Source } from "../types";
import { useToast } from "../ui";
import { JobBar, ModelOffer, useModelReady, type useJob } from "./Jobs";

/** A video without Japanese subtitles: it still plays, while the app makes them or waits for a file. */
export function NoLines({ src, back, player, onAdded, captions }: { src: Source; back: ReactNode; player: ReactNode; onAdded: () => void; captions: ReturnType<typeof useJob> }) {
  const toast = useToast();
  const speechReady = useModelReady("speech");
  const ffmpegReady = useModelReady("ffmpeg");
  const ytdlpReady = useModelReady("ytdlp");
  const waitsFor = src.kind === "youtube" && ytdlpReady === false ? "ytdlp" : ffmpegReady === false ? "ffmpeg" : null;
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
    <main className="study study-bare">
      <header className="study-bar">
        <div className="study-title">
          {back}
          <div>
            <h1 lang="ja">{src.title}</h1>
            <p className="muted">{KIND[src.kind].label} · chưa có phụ đề tiếng Nhật</p>
          </div>
        </div>
      </header>
      <div className="study-left">
        <div className="watch">{player}</div>
      </div>
      <aside className="side no-lines" aria-label="Thêm phụ đề">
        <h2>Video này chưa có phụ đề tiếng Nhật</h2>
        <p className="muted">
          {src.kind === "youtube" ? "Fukikae lấy riêng phần âm thanh (không tải video), nghe và tự tạo phụ đề ngay trên máy." : "Fukikae nghe video và tự tạo phụ đề ngay trên máy."} Câu nào xong là học được câu đó. Video 10 phút mất khoảng 5 đến 10 phút.
        </p>
        {captions.job.running ? (
          <JobBar kind="captions" job={captions.job} onCancel={captions.cancel} />
        ) : waitsFor ? (
          <ModelOffer key={waitsFor} id={waitsFor} what={waitsFor === "ytdlp" ? "phần lấy âm thanh YouTube để tạo phụ đề" : "bộ xử lý video để tạo phụ đề"} />
        ) : speechReady ? (
          <button className="btn btn-primary" type="button" onClick={captions.start}>
            <Icon name="wave" />
            Tạo phụ đề bằng Whisper
          </button>
        ) : (
          speechReady === false && <ModelOffer id="speech" also="translation" what="mô hình tạo phụ đề Whisper" />
        )}
        {captions.job.error && (
          <p className="field-err" role="alert">
            <Icon name="info" />
            <span>{captions.job.error}</span>
          </p>
        )}
        <p className="muted">Hoặc dùng file phụ đề .srt, .ass, .vtt bạn đã có. Kéo thả vào cửa sổ cũng được.</p>
        <button className="btn btn-quiet" type="button" onClick={pick}>
          <Icon name="folder" />
          Chọn file phụ đề
        </button>
        {err && (
          <p className="field-err" role="alert">
            <Icon name="info" />
            <span>{err}</span>
          </p>
        )}
      </aside>
    </main>
  );
}
