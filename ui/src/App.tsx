import { useCallback, useEffect, useState } from "react";
import { getCurrentWebview } from "@tauri-apps/api/webview";
import { api, errorText, inTauri } from "./api";
import { Icon, IconSprite } from "./Icons";
import { pickFiles } from "./lib";
import type { Settings } from "./types";
import { applyTheme, DEFAULT_SETTINGS, go, href, SettingsCtx, ToastProvider, useRoute, useToast } from "./ui";
import { Home } from "./screens/Home";
import { Study } from "./screens/Study";
import { Review } from "./screens/Review";
import { SettingsScreen } from "./screens/Settings";

export type Importer = { busy: string | null; error: string | null; open: (paths: string[]) => void; clearError: () => void };

function useImporter(): Importer {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const open = useCallback(async (paths: string[]) => {
    const { videos, subtitles } = pickFiles(paths);
    if (videos.length === 0 && subtitles.length === 0) {
      setError("File này không phải video hay phụ đề. Chọn .mp4, .mkv, .webm, .mov kèm .srt, .ass hoặc .vtt.");
      return;
    }
    setError(null);
    setBusy(videos[0]?.split(/[\\/]/).pop() ?? "video");
    try {
      const id = await api.importFiles([...videos, ...subtitles]);
      go({ name: "study", id });
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(null);
    }
  }, []);
  return { busy, error, open, clearError: () => setError(null) };
}

function Shell() {
  const route = useRoute();
  const toast = useToast();
  const importer = useImporter();
  const [due, setDue] = useState(0);
  const [dragging, setDragging] = useState(false);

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

      {route.name === "home" && <Home importer={importer} />}
      {route.name === "study" && <Study key={`${route.id}-${route.line ?? ""}`} id={route.id} lineId={route.line} />}
      {route.name === "review" && <Review onDue={setDue} />}
      {route.name === "settings" && <SettingsScreen />}

      {(dragging || importer.busy) && (
        <div className="drop-veil" role="status">
          <div className="drop-veil-card">
            {importer.busy ? (
              <>
                <span className="spinner" aria-hidden="true" />
                <b>Đang chuẩn bị {importer.busy}</b>
                <span className="muted small">Đọc phụ đề, chuyển định dạng video nếu cần. Video dài có thể mất vài chục giây.</span>
              </>
            ) : (
              <>
                <Icon name="film" className="ico big" />
                <b>Thả video và phụ đề vào đây</b>
                <span className="muted small">Một video .mp4 .mkv .webm .mov, kèm .srt .ass .vtt tiếng Nhật và tiếng Việt</span>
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
