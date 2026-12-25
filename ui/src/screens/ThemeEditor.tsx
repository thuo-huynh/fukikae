import { useEffect, useMemo, useState } from "react";
import { save as saveDialog } from "@tauri-apps/plugin-dialog";
import { api, errorText, inTauri } from "../api";
import { Color, Head, Row, Segmented } from "../components/Controls";
import { Cover } from "../components/Cover";
import { JaLine } from "../components/JaLine";
import { Icon } from "../Icons";
import { useLibrary } from "../library";
import { SAMPLE } from "../sample";
import { useSettings } from "../settings";
import { across, BUILT_IN, BASE, FALLBACK, freeName, isOwn, pairs, READABLE, type Base, type Kind, type Theme } from "../themes";
import type { LibraryItem } from "../types";
import { Confirm, go, href, useToast } from "../ui";

const NAMES: Record<Base, [string, string?]> = {
  accent: ["Màu nhấn", "Nút chính, câu đang phát, từ đã lưu"],
  bg: ["Nền"],
  surface: ["Mặt nổi", "Hộp thoại, ô nhập"],
  ink: ["Chữ"],
  glow1: ["Ánh màu trên"],
  glow2: ["Ánh màu dưới"],
};
const BACK = { name: "settings", tab: "look" } as const;

/** Makes a theme from the one in use, or changes one of the learner's own. The whole app shows it
 *  while it is being made; leaving without saving puts everything back. */
export function ThemeEditor({ id }: { id: string }) {
  const { settings, set, showTheme, theme: current, themes, preview } = useSettings();
  const { home } = useLibrary();
  const toast = useToast();
  const old = themes.find((t) => t.id === id && isOwn(t));
  const [start] = useState<Theme>(() => {
    if (old) return old;
    const { name, kind } = current;
    return { ...(Object.fromEntries(BASE.map((c) => [c, current[c]])) as Record<Base, string>), id: `own-${Date.now().toString(36)}`, name: freeName(`${name} của tôi`, themes), kind };
  });
  const [draft, setDraft] = useState(start);
  const [removing, setRemoving] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => preview(draft), [preview, draft]);
  useEffect(() => () => preview(null), [preview]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && !e.defaultPrevented && !document.querySelector("[aria-modal]") && go(BACK);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, []);

  const own = useMemo(() => themes.filter(isOwn), [themes]);
  const change = (part: Partial<Theme>) => setDraft((d) => ({ ...d, ...part }));
  const changeKind = (kind: Kind) => {
    if (kind === draft.kind) return;
    // Dark text colours on a light page would be unreadable: take the page of that kind, keep the colours.
    const { bg, surface, ink } = start.kind === kind ? start : BUILT_IN.find((t) => t.id === FALLBACK[kind])!;
    change({ kind, bg, surface, ink });
  };
  const fromCover = async (item: LibraryItem) => {
    try {
      const color = await api.coverColor(item.id);
      if (color) change({ accent: color, glow1: color, glow2: across(color) });
      else toast("Ảnh này gần như không có màu. Chọn ảnh khác nhé.");
    } catch (e) {
      toast(errorText(e));
    }
  };

  const name = draft.name.trim();
  const save = async () => {
    const others = own.filter((t) => t.id !== draft.id);
    const done: Theme = { ...draft, name: freeName(name, themes.filter((t) => t.id !== draft.id)) };
    setBusy(true);
    const ok = await set("own_themes", JSON.stringify(old ? own.map((t) => (t.id === done.id ? done : t)) : [...others, done]));
    setBusy(false);
    if (!ok) return;
    showTheme(done);
    toast(`Đã lưu theme ${done.name}`);
    go(BACK);
  };
  const remove = async () => {
    setRemoving(false);
    if (settings.theme_night === draft.id) await set("theme_night", FALLBACK.dark);
    if (settings.theme_day === draft.id) await set("theme_day", FALLBACK.light);
    if (await set("own_themes", JSON.stringify(own.filter((t) => t.id !== draft.id)))) {
      toast(`Đã xoá theme ${start.name}`);
      go(BACK);
    }
  };
  const exportFile = async () => {
    if (!inTauri) return toast("Chỉ xuất được trong app Fukikae");
    const to = await saveDialog({ title: "Xuất theme", defaultPath: `${start.name.replace(/[\\/:*?"<>|]/g, " ")}.json`, filters: [{ name: "Theme của Fukikae", extensions: ["json"] }] });
    if (!to) return;
    api.exportTheme(draft.id, to).then(
      () => toast("Đã xuất theme"),
      (e) => toast(errorText(e)),
    );
  };

  const covers = (home?.library ?? []).filter((l) => l.cover).slice(0, 5);
  const checks = pairs(draft);
  return (
    <main className="page theme-editor">
      <div className="page-top">
        <h1>{old ? "Sửa theme" : "Tạo theme"}</h1>
        <div className="acts">
          <a className="btn btn-quiet" href={href(BACK)}>
            Huỷ
          </a>
          <button className="btn btn-quiet" type="button" onClick={() => setDraft(start)} disabled={draft === start}>
            Làm lại
          </button>
          <button className="btn btn-primary" type="button" onClick={save} disabled={!name || busy}>
            Lưu theme
          </button>
        </div>
      </div>
      <div className="set-cols">
        <section>
          <Head title="Màu" />
          <Row name="Tên theme">
            <input className="field theme-name" aria-label="Tên theme" maxLength={60} value={draft.name} onChange={(e) => change({ name: e.target.value })} />
          </Row>
          <Row name="Loại">
            <Segmented label="Loại" value={draft.kind} options={[["dark", "Tối"], ["light", "Sáng"]]} onChange={changeKind} />
          </Row>
          {(Object.keys(NAMES) as Base[]).map((c) => (
            <Row key={c} name={NAMES[c][0]} hint={NAMES[c][1]}>
              <Color label={NAMES[c][0]} value={draft[c]} onChange={(v) => change({ [c]: v })} />
            </Row>
          ))}
          {covers.length > 0 && (
            <Row name="Lấy màu từ một video">
              <span className="cover-picks">
                {covers.map((l) => (
                  <button key={l.id} type="button" aria-label={`Lấy màu từ ${l.title}`} title={l.title} onClick={() => fromCover(l)}>
                    <Cover item={l} />
                  </button>
                ))}
              </span>
            </Row>
          )}
          {old && (
            <Row name="Theme này">
              <span className="acts">
                <button className="btn btn-quiet sm" type="button" onClick={exportFile} disabled={draft !== start} title={draft !== start ? "Lưu trước rồi mới xuất" : undefined}>
                  <Icon name="upload" />
                  Xuất ra file
                </button>
                <button className="btn btn-quiet sm" type="button" onClick={() => setRemoving(true)}>
                  <Icon name="trash" />
                  Xoá
                </button>
              </span>
            </Row>
          )}
        </section>
        <section className="theme-side">
          <Head title="Xem trước" note="Cả app cũng đang dùng thử các màu này." />
          <div className="theme-sample">
            <p className="ja" lang="ja">
              <JaLine ja="" words={SAMPLE.words} isSaved={(w) => w.lemma === "お寺"} />
            </p>
            <p className="muted">{SAMPLE.vi}</p>
            <div className="acts" aria-hidden="true">
              <span className="btn btn-primary sm">Học tiếp</span>
              <span className="btn btn-quiet sm">Dán văn bản</span>
            </div>
          </div>
          <h3>Độ dễ đọc</h3>
          <ul className="checks" aria-label="Độ dễ đọc">
            {checks.map(([what, ink, on, ratio]) => (
              <li key={what}>
                <span className="aa" style={{ color: ink, background: on }} aria-hidden="true">
                  Aa
                </span>
                <span>
                  <b>{what}</b>
                  <small className={ratio < READABLE ? "bad" : "muted"}>
                    {ratio >= READABLE ? "Dễ đọc" : what.startsWith("Màu nhấn") ? "Dưới 4,5:1. App tự chỉnh khi dùng làm chữ." : "Dưới 4,5:1, chữ sẽ khó đọc."}
                  </small>
                </span>
                <span className="num">{ratio.toFixed(1).replace(".", ",")}:1</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      {removing && (
        <Confirm title={`Xoá theme “${start.name}”?`} body="Nếu đang dùng theme này, app trở về theme mặc định cùng loại. Muốn giữ lại thì xuất ra file trước." yes="Xoá" no="Giữ lại" onYes={remove} onNo={() => setRemoving(false)} />
      )}
    </main>
  );
}
