// Adding a Source: a YouTube link, files, or pasted text. On Home, in the library and on the welcome screen.
import { useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { inTauri } from "../api";
import type { Importer } from "../App";
import { PDF_EXTS, SUBTITLE_EXTS, VIDEO_EXTS } from "../exts";
import { Icon } from "../Icons";
import { Dialog } from "../ui";

export async function chooseFiles(importer: Importer) {
  if (!inTauri) return importer.open(["mau.mp4"]);
  const picked = await openDialog({
    multiple: true,
    title: "Chọn video kèm phụ đề, hoặc một file PDF",
    filters: [
      { name: "Video, phụ đề, PDF", extensions: [...VIDEO_EXTS, ...SUBTITLE_EXTS, ...PDF_EXTS] },
      { name: "Video", extensions: VIDEO_EXTS },
      { name: "Phụ đề", extensions: SUBTITLE_EXTS },
      { name: "PDF", extensions: PDF_EXTS },
    ],
  });
  if (picked) importer.open(Array.isArray(picked) ? picked : [picked]);
}

export function PasteDialog({ importer, onClose }: { importer: Importer; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [text, setText] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title="Dán văn bản tiếng Nhật" className="wide" onClose={onClose}>
      <form
        className="stack"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const error = await importer.openText(title, text);
          setBusy(false);
          if (error) setErr(error);
          else onClose();
        }}
      >
        <label className="stack-label">
          Tên bài, có thể bỏ trống
          <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label className="stack-label">
          Nội dung
          <textarea
            className="field"
            lang="ja"
            rows={8}
            data-autofocus
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setErr(null);
            }}
          />
        </label>
        {err && (
          <p className="field-err" role="alert">
            <Icon name="warn" />
            <span>{err}</span>
          </p>
        )}
        <div className="dlg-actions">
          <span className="muted small grow">{text.length.toLocaleString("vi-VN")} ký tự</span>
          <button className="btn btn-quiet" type="button" onClick={onClose}>
            Huỷ
          </button>
          <button className="btn btn-primary" type="submit" disabled={!text.trim() || busy}>
            Mở để học
          </button>
        </div>
      </form>
    </Dialog>
  );
}

export function AddSource({ importer }: { importer: Importer }) {
  const [link, setLink] = useState("");
  const [paste, setPaste] = useState(false);
  const failed = importer.error && link;
  return (
    <div className="add">
      <form
        className="add-row"
        noValidate
        onSubmit={async (e) => {
          e.preventDefault();
          if (link.trim() && (await importer.openYoutube(link.trim()))) setLink("");
        }}
      >
        <div className={`add-link${failed ? " invalid" : ""}`}>
          <Icon name="link" />
          <input
            type="url"
            aria-label="Link YouTube"
            aria-invalid={!!failed}
            placeholder="Dán link YouTube để học"
            autoComplete="off"
            value={link}
            onChange={(e) => {
              setLink(e.target.value);
              importer.clearError();
            }}
          />
          <button className="btn btn-ink sm" type="submit" disabled={!link.trim() || !!importer.busy}>
            Mở
          </button>
        </div>
        <button className="btn btn-quiet" type="button" onClick={() => chooseFiles(importer)} disabled={!!importer.busy}>
          <Icon name="folder" />
          Chọn file
        </button>
        <button className="btn btn-quiet" type="button" onClick={() => setPaste(true)}>
          <Icon name="text" />
          Dán văn bản
        </button>
      </form>
      {importer.error && (
        <p className="field-err" role="alert">
          <Icon name="warn" />
          <span>{importer.error}</span>
        </p>
      )}
      {paste && <PasteDialog importer={importer} onClose={() => setPaste(false)} />}
    </div>
  );
}
