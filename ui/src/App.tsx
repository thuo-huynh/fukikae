import { useCallback, useEffect, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { api, errorText, inTauri } from "./api";
import { Icon, IconSprite } from "./Icons";
import { AutoDownloadBar } from "./components/Models";
import { importPlan } from "./lib";
import type { Settings } from "./types";
import { applyTheme, DEFAULT_SETTINGS, go, href, RELOAD_EVENT, SettingsCtx, ToastProvider, useRoute, useToast } from "./ui";
import { Home } from "./screens/Home";
import { Study } from "./screens/Study";
import { Review } from "./screens/Review";
import { SettingsScreen } from "./screens/Settings";

export type Importer = {
  busy: string | null;
  error: string | null;
  open: (paths: string[]) => void;
  openYoutube: (link: string) => Promise<boolean>;
  openText: (title: string, text: string) => Promise<string | null>;
  clearError: () => void;
};


function useImporter(studying: number | null): Importer {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const run = useCallback(async (label: string, work: () => Promise<number | void>) => {
    setError(null);
    setBusy(label);
    try {
      const id = await work();
      if (typeof id === "number") go({ name: "study", id });
      return true;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setBusy(null);
    }
  }, []);
  const open = useCallback(
    async (paths: string[]) => {
      const plan = importPlan(paths, studying);
      const name = (p: string) => p.split(/[\\/]/).pop() ?? p;
      if (plan.kind === "none") {
        setError("File này không mở được. Chọn video (.mp4, .mkv, .webm, .mov) kèm phụ đề (.srt, .ass, .vtt), hoặc một file PDF.");
      } else if (plan.kind === "video") {
        await run(name(plan.files[0]), () => api.importFiles(plan.files));
      } else if (plan.kind === "pdf") {
        await run(name(plan.path), () => api.importPdf(plan.path));
      } else {
        const ok = await run("phụ đề", () => api.attachSubtitles(plan.sourceId, plan.files));
        if (ok) {
          window.dispatchEvent(new Event(RELOAD_EVENT));
          toast("Đã thêm phụ đề");
        }
      }
    },
    [studying, run, toast],
  );
  const openYoutube = useCallback((link: string) => run("video YouTube", () => api.addYoutube(link)), [run]);
  const openText = useCallback(async (title: string, text: string) => {
    try {
      go({ name: "study", id: await api.addText(title, text) });
      return null;
    } catch (e) {
      return errorText(e);
    }
  }, []);
  return { busy, error, open, openYoutube, openText, clearError: () => setError(null) };
}

function Shell() {
  const route = useRoute();
  const toast = useToast();
  const importer = useImporter(route.name === "study" ? route.id : null);
  const [due, setDue] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [crashed, setCrashed] = useState<string[]>([]);

  useEffect(() => {
    api.interrupted().then(setCrashed, () => {});
  }, []);

  useEffect(() => {
    api.home().then((h) => setDue(h.dueCount), () => {});
  }, [route]);

  // Files dropped anywhere on the window open as a new Source.
  useEffect(() => {
    if (!inTauri) return;
    const off = getCurrentWebview().onDragDropEvent((e) => {
      if (e.payload.type === "enter" || e.payload.type === "over") setDragging(true);
      else if (e.payload.type === "leave") setDragging(false);
      else if (e.payload.type === "drop") {
        setDragging(false);
        importer.open(e.payload.paths);
      }
    });
    return () => {
      off.then((f) => f());
    };
  }, [importer.open]);

  useEffect(() => {
    if (importer.error && route.name !== "home") toast(importer.error);
  }, [importer.error, route.name, toast]);

  const nav = route.name;
  return (
    <div className="app">
      <nav className="rail" aria-label="Điều hướng chính">
        <a className="brand" href={href({ name: "home" })} aria-label="Fukikae, trang chủ">
          <span lang="ja">吹替</span>
        </a>
        <a className="rail-link" href={href({ name: "home" })} aria-current={nav === "home" ? "page" : undefined}>
          <Icon name="home" className="" />
          <span>Trang chủ</span>
        </a>
        <a className="rail-link" href={href({ name: "review" })} aria-current={nav === "review" ? "page" : undefined}>
          <Icon name="review" className="" />
          <span>Ôn tập</span>
          {due > 0 && (
            <b className="rail-badge" aria-label={`${due} thẻ đến hạn`}>
              {due > 99 ? "99+" : due}
            </b>
          )}
        </a>
        <span className="rail-spacer" />
        {!inTauri && <span className="rail-sample" title="Chạy trên trình duyệt với dữ liệu mẫu">Dữ liệu mẫu</span>}
        <a className="rail-link" href={href({ name: "settings" })} aria-current={nav === "settings" ? "page" : undefined}>
          <Icon name="gear" className="" />
          <span>Cài đặt</span>
        </a>
      </nav>

      <div className="main">
        <AutoDownloadBar />
        {route.name === "home" && <Home importer={importer} />}
        {route.name === "study" && <Study key={`${route.id}-${route.line ?? ""}`} id={route.id} lineId={route.line} />}
        {route.name === "review" && <Review onDue={setDue} />}
        {route.name === "settings" && <SettingsScreen />}
      </div>

      {crashed.length > 0 && (
        <div className="crash-note" role="alert">
          <b>Lần trước Fukikae bị tắt đột ngột khi đang làm:</b>
          <ul>
            {crashed.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
          <p className="muted small">Chi tiết nằm trong nhật ký. Gửi file fukikae.log cho người phát triển để tìm lỗi.</p>
          <div className="toggles">
            <button className="btn btn-quiet sm" type="button" onClick={() => api.openLogs().catch((e) => toast(errorText(e)))}>
              Mở thư mục nhật ký
            </button>
            <button className="btn btn-quiet sm" type="button" onClick={() => setCrashed([])}>
              Đóng
            </button>
          </div>
        </div>
      )}

      {(dragging || importer.busy) && (
        <div className="drop-veil" role="status">
          <div className="drop-veil-card">
            {importer.busy ? (
              <>
                <span className="spinner" aria-hidden="true" />
                <b>Đang chuẩn bị {importer.busy}</b>
                <span className="muted small">Đọc phụ đề, tách câu, chuyển định dạng video nếu cần. Việc này có thể mất vài chục giây.</span>
              </>
            ) : (
              <>
                <Icon name="film" className="ico big" />
                <b>{route.name === "study" ? "Thả phụ đề, video hoặc PDF vào đây" : "Thả video, phụ đề hoặc PDF vào đây"}</b>
                <span className="muted small">Video .mp4 .mkv .webm .mov kèm .srt .ass .vtt tiếng Nhật và tiếng Việt, hoặc một file .pdf</span>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function App() {
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  useEffect(() => {
    api.settings().then(setSettings, () => {});
  }, []);
  useEffect(() => {
    applyTheme(settings.theme);
    document.documentElement.dataset.jaSize = settings.ja_size;
    if (settings.theme !== "system") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const on = () => applyTheme("system");
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [settings.theme, settings.ja_size]);
  const set = useCallback((k: keyof Settings, v: string) => {
    setSettings((s) => ({ ...s, [k]: v }));
    api.setSetting(k, v).catch(() => {});
  }, []);
  return (
    <SettingsCtx.Provider value={{ settings, set }}>
      <ToastProvider>
        <IconSprite />
        <Shell />
      </ToastProvider>
    </SettingsCtx.Provider>
  );
}
