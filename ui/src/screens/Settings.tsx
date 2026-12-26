import { useEffect, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { api, errorText, inTauri, onEvent } from "../api";
import { Color, Head, Range, Row, Segmented, Select, Switch } from "../components/Controls";
import { JaLine } from "../components/JaLine";
import { type View, VIEWS } from "../components/Lines";
import { ModelRows } from "../components/Models";
import { StageLine } from "../components/Stage";
import { Played } from "../components/Timeline";
import { useVoice } from "../components/Voice";
import { Icon } from "../Icons";
import { SAMPLE } from "../sample";
import { UI_FONTS, useSettings } from "../settings";
import { ACTIONS, clash, combo, Key, shown, useKeymap, type Action } from "../shortcuts";
import { isOwn, resolve, type Theme } from "../themes";
import type { DataInfo, MiniStyle, Settings, VoiceStyle } from "../types";
import { Confirm, href, SETTINGS_TABS, useToast, type SettingsTab } from "../ui";
import { voiceReady } from "../voice";

/** A setting that is only on or off. */
function useOnOff() {
  const { settings, set } = useSettings();
  return (key: keyof Settings, label: string) => <Switch label={label} on={settings[key] === "on"} onChange={(on) => set(key, on ? "on" : "off")} />;
}

function ThemeTile({ theme, picked, onPick }: { theme: Theme; picked: boolean; onPick: () => void }) {
  const { vars } = resolve(theme, { glow: "medium" });
  return (
    <button className="theme" type="button" aria-pressed={picked} aria-label={`${theme.name}, ${theme.kind === "dark" ? "tối" : "sáng"}`} onClick={onPick}>
      <span className="pic" style={vars as CSSProperties} aria-hidden="true">
        <span className="bar">
          <i className="on" />
          <i style={{ width: "75%" }} />
          <i />
          <i style={{ width: "65%" }} />
        </span>
        <span className="body">
          <span lang="ja">
            新しい<em>発見</em>
          </span>
          <i style={{ width: "46%", marginTop: 5 }} />
          <span className="grow" />
          <i className="on" style={{ width: "70%" }} />
        </span>
      </span>
      <span className="name">
        {theme.name}
        <span className="num">{theme.kind === "dark" ? "tối" : "sáng"}</span>
      </span>
    </button>
  );
}

/** Suggested accents. */
const SWATCHES = [["#FF8A5C", "Cam"], ["#FFD84D", "Vàng"], ["#6BE58F", "Xanh lá"], ["#6CC8FF", "Xanh dương"], ["#FF8FC0", "Hồng"]] as const;

function Look() {
  const { settings, set, reload, theme, themes, adjusted } = useSettings();
  const toast = useToast();
  const onOff = useOnOff();
  const name = (id: string) => themes.find((t) => t.id === id)?.name ?? "";
  const pick = (t: Theme) => {
    set(t.kind === "dark" ? "theme_night" : "theme_day", t.id);
    // Outside "Theo Windows", picking a theme is also picking its mode.
    if (settings.theme !== "system") set("theme", t.kind);
  };
  const importFile = async () => {
    if (!inTauri) return toast("Chỉ nhập được trong app Torii");
    const from = await openDialog({ title: "Nhập theme", filters: [{ name: "Theme của Torii", extensions: ["json"] }] });
    if (typeof from !== "string") return;
    try {
      await api.importTheme(from);
      reload();
      toast("Đã thêm theme vào cuối danh sách");
    } catch (e) {
      toast(errorText(e));
    }
  };
  const pair = [settings.theme_day, settings.theme_night];
  return (
    <section>
      <Head
        title="Theme"
        note={settings.theme === "system" ? `Ngày: ${name(settings.theme_day)}. Đêm: ${name(settings.theme_night)}` : theme.name}
        end={<Segmented label="Chế độ" value={settings.theme} onChange={(v) => set("theme", v)} options={[["dark", "Tối"], ["light", "Sáng"], ["system", "Theo Windows"]]} />}
      />
      <div className="themes" role="group" aria-label="Theme">
        {themes.map((t) => (
          <div key={t.id} className="theme-cell">
            <ThemeTile theme={t} picked={settings.theme === "system" ? pair.includes(t.id) : t.id === theme.id} onPick={() => pick(t)} />
            {isOwn(t) && (
              <a className="icon-btn sm" href={href({ name: "theme", id: t.id })} aria-label={`Sửa theme ${t.name}`} title="Sửa theme này">
                <Icon name="edit" />
              </a>
            )}
          </div>
        ))}
      </div>
      <div className="acts theme-acts">
        <a className="btn btn-quiet" href={href({ name: "theme", id: "new" })}>
          <Icon name="palette" />
          Tạo theme
        </a>
        <button className="btn btn-quiet" type="button" onClick={importFile}>
          <Icon name="download" />
          Nhập từ file
        </button>
      </div>
      <div className="sample" role="group" aria-label="Câu mẫu">
        <div className="say">
          <p className="ja" lang="ja">
            <JaLine ja="" words={SAMPLE.words} isSaved={(w) => w.lemma === "お寺"} />
          </p>
          <p>{SAMPLE.vi}</p>
        </div>
        <span className="mt-flag">Dịch máy</span>
      </div>
      <div className="set-cols">
        <section>
          <Head title="Màu" />
          <Row
            name="Màu nhấn"
            hint={
              adjusted
                ? `Màu này khó đọc trên theme ${theme.name} nên app chỉnh thành ${adjusted}.`
                : settings.accent === "video"
                  ? "Lấy từ ảnh của bài khi đang học. Bài không có ảnh thì dùng màu của theme."
                  : undefined
            }
          >
            <Segmented label="Màu nhấn" value={settings.accent} onChange={(v) => set("accent", v)} options={[["theme", "Theo theme"], ["video", "Theo video"], ["own", "Tự chọn"]]} />
          </Row>
          {settings.accent === "own" && (
            <Row name="Màu của bạn">
              <span className="swatches">
                {SWATCHES.map(([c, name]) => (
                  <button key={c} type="button" className="swatch" style={{ background: c }} aria-label={name} title={name} aria-pressed={settings.accent_color.toUpperCase() === c} onClick={() => set("accent_color", c)} />
                ))}
                <Color label="Chọn màu khác" value={settings.accent_color} onChange={(v) => set("accent_color", v)} />
              </span>
            </Row>
          )}
          <Row name="Ánh màu nền">
            <Segmented label="Ánh màu nền" value={settings.glow} onChange={(v) => set("glow", v)} options={[["off", "Tắt"], ["soft", "Nhẹ"], ["medium", "Vừa"], ["strong", "Đậm"]]} />
          </Row>
          <Row name="Chuyển động" hint="Chỉ chạy khi đang phát.">
            <Segmented label="Chuyển động" value={settings.glow_motion} onChange={(v) => set("glow_motion", v)} options={[["clouds", "Mây mềm"], ["lava", "Giọt lava"], ["still", "Đứng yên"]]} />
          </Row>
          <Row name="Ánh màu đi một vòng">
            <Range label="Ánh màu đi một vòng" value={Number(settings.glow_lap)} min={10} max={90} step={5} show={(v) => `${v} giây`} onChange={(v) => set("glow_lap", String(v))} />
          </Row>
          <Row name="Viền sáng quanh cửa sổ khi phát">{onOff("edge_light", "Viền sáng quanh cửa sổ khi phát")}</Row>
        </section>
        <section>
          <Head title="Bố cục" />
          <Row name="Bo góc">
            <Segmented label="Bo góc" value={settings.radius} onChange={(v) => set("radius", v)} options={[["square", "Vuông"], ["slight", "Nhẹ"], ["medium", "Vừa"], ["round", "Tròn"]]} />
          </Row>
          <Row name="Thanh thời gian" hint={<span className="tl-sample"><Played share={0.45} /></span>}>
            <Segmented label="Thanh thời gian" value={settings.timeline} onChange={(v) => set("timeline", v)} options={[["wave", "Sóng"], ["still", "Sóng yên"], ["line", "Thẳng"]]} />
          </Row>
          <Row name="Cỡ giao diện">
            <Range label="Cỡ giao diện" value={Number(settings.ui_scale)} min={80} max={150} step={10} show={(v) => `${v}%`} onChange={(v) => set("ui_scale", String(v))} />
          </Row>
          <Row name="Font giao diện" hint="Chữ Nhật giữ font riêng.">
            <Select label="Font giao diện" value={settings.ui_font} onChange={(v) => set("ui_font", v)} options={Object.entries(UI_FONTS)} />
          </Row>
          <Row name="Danh sách gọn" hint="Dòng thấp hơn ở phụ đề và thư viện.">
            {onOff("compact_list", "Danh sách gọn")}
          </Row>
        </section>
      </div>
    </section>
  );
}

function Subtitles() {
  const { settings, set } = useSettings();
  const onOff = useOnOff();
  const words = settings.default_furigana === "on" ? SAMPLE.words : SAMPLE.words.map((w) => ({ ...w, ruby: [{ text: w.surface, reading: null }] }));
  return (
    <>
      <div className="preview" role="group" aria-label="Xem trước phụ đề">
        <span className="cap">Xem trước</span>
        {settings.default_view !== "vi" && <StageLine line={{ ja: SAMPLE.words.map((w) => w.surface).join(""), words }} roles={settings.default_roles === "on"} isSaved={(w) => w.lemma === "お寺"} />}
        {settings.default_view !== "jp" && (
          <div className="vi-line">
            <p>{SAMPLE.vi}</p>
            <span className="mt-flag">Dịch máy</span>
          </div>
        )}
      </div>
      <div className="set-cols">
        <section>
          <Head title="Câu tiếng Nhật" />
          <Row name="Cỡ chữ" hint="Áp dụng cho câu đang học và thẻ ôn.">
            <Segmented label="Cỡ chữ" value={settings.ja_size} onChange={(v) => set("ja_size", v)} options={[["m", "Vừa"], ["l", "Lớn"], ["xl", "Rất lớn"]]} />
          </Row>
          <Row name="Font chữ Nhật">
            <Segmented label="Font chữ Nhật" value={settings.ja_font} onChange={(v) => set("ja_font", v)} options={[["gothic", "Gothic"], ["mincho", "Mincho"]]} />
          </Row>
          <Row name="Hiện furigana khi mở bài">{onOff("default_furigana", "Hiện furigana khi mở bài")}</Row>
          <Row name="Tô ngữ pháp khi mở bài" hint="Chủ ngữ, động từ và cụm cố định, có tên bên dưới.">
            {onOff("default_roles", "Tô ngữ pháp khi mở bài")}
          </Row>
        </section>
        <section>
          <Head title="Phụ đề" />
          <Row
            name="Kiểu hiển thị khi mở bài"
            hint={
              <>
                Trong bài đổi nhanh bằng phím <Key of="view" />.
              </>
            }
          >
            <Segmented label="Kiểu hiển thị khi mở bài" value={settings.default_view as View} onChange={(v) => set("default_view", v)} options={VIEWS} />
          </Row>
          <Row name="Tự dịch câu chưa có bản Việt" hint="Khi tắt, bạn vẫn dịch được bằng nút trong màn học. Câu do máy dịch luôn có nhãn Dịch máy.">
            {onOff("auto_translate", "Tự dịch câu chưa có bản Việt")}
          </Row>
        </section>
      </div>
    </>
  );
}

/** The voices of the downloaded Model, and what they sound like. */
function VoiceSection() {
  const { settings, set } = useSettings();
  const { speak, note } = useVoice();
  const [voices, setVoices] = useState<VoiceStyle[] | "missing" | { error: string } | null>(null);
  useEffect(() => {
    let live = true;
    const load = async () => {
      const found = (await voiceReady()) ? await api.voices().catch((e) => ({ error: errorText(e) })) : "missing";
      if (live) setVoices(found);
    };
    load();
    const off = onEvent("model-done", load);
    return () => {
      live = false;
      off();
    };
  }, []);
  const picked = Array.isArray(voices) ? (voices.find((v) => String(v.id) === settings.voice) ?? voices.find((v) => v.default) ?? voices[0]) : undefined;
  return (
    <section>
      <Head title="Giọng đọc" />
      <Row name="Giọng" hint="Đọc từ và câu không có âm gốc.">
        {voices === null ? (
          <span className="spinner" role="status" aria-label="Đang nạp giọng đọc" />
        ) : voices === "missing" ? (
          <span className="muted small">
            Chưa tải giọng đọc. <a href={href({ name: "settings", tab: "models" })}>Mở Từ điển và mô hình</a>
          </span>
        ) : Array.isArray(voices) && picked ? (
          <Select label="Giọng" value={String(picked.id)} options={voices.map((v) => [String(v.id), `${v.speaker} (${v.style})`] as const)} onChange={(v) => set("voice", v)} />
        ) : (
          <span className="field-err small">{Array.isArray(voices) ? "Mô hình không có giọng nào." : voices.error}</span>
        )}
      </Row>
      {picked && (
        <Row name="Câu mẫu" hint={note ?? `VOICEVOX:${picked.speaker}`}>
          <button className="btn btn-quiet sm" type="button" onClick={() => speak(SAMPLE.words.map((w) => w.surface).join(""))}>
            <Icon name="speaker" />
            Nghe thử
          </button>
        </Row>
      )}
    </section>
  );
}

function Learning() {
  const { settings, set } = useSettings();
  const toast = useToast();
  /** Saved first; Windows may still say no, and then the learner hears why. */
  const windows = async (key: "tray" | "autostart", on: boolean) => {
    if (await set(key, on ? "on" : "off")) api.followWindows().catch((e) => toast(errorText(e)));
  };
  const onOff = useOnOff();
  return (
    <div className="set-cols">
      <section>
        <Head title="Phát" />
        <Row name="Tốc độ khi mở bài" hint="Giữ nguyên cao độ giọng nói.">
          <Range label="Tốc độ khi mở bài" value={Number(settings.speed)} min={50} max={150} step={5} show={(v) => `${String(v / 100).replace(".", ",")}×`} onChange={(v) => set("speed", String(v))} />
        </Row>
        <Row name="Số lần lặp mỗi câu" hint="Dùng ở chế độ Lặp câu.">
          <Range label="Số lần lặp mỗi câu" value={Number(settings.loops)} min={1} max={10} step={1} show={(v) => `${v} lần`} onChange={(v) => set("loops", String(v))} />
        </Row>
        <Row name="Dừng video khi tra từ" hint="Đóng ô tra từ thì phát tiếp.">
          {onOff("pause_on_lookup", "Dừng video khi tra từ")}
        </Row>
      </section>
      <section>
        <Head title="Luyện nói và nghe" />
        <Row name="Dừng sau mỗi câu khi Shadowing">{onOff("pause_after_line", "Dừng sau mỗi câu khi Shadowing")}</Row>
        <Row name="Che các câu chưa nghe" hint="Dùng ở chế độ Luyện nghe.">
          {onOff("hide_unheard", "Che các câu chưa nghe")}
        </Row>
      </section>
      <section>
        <Head title="Ôn tập" />
        <Row name="Số thẻ tối đa mỗi ngày" hint="Nghỉ vài ngày thì thẻ dồn lại cũng không quá số này.">
          <Range label="Số thẻ tối đa mỗi ngày" value={Number(settings.daily_cards)} min={20} max={300} step={10} show={(v) => `${v} thẻ`} onChange={(v) => set("daily_cards", String(v))} />
        </Row>
        <Row name="Tự phát câu gốc khi lật thẻ" hint="Không có âm gốc thì dùng giọng đọc, nếu đã tải.">
          {onOff("autoplay_example", "Tự phát câu gốc khi lật thẻ")}
        </Row>
        <Row name="Nhắc ôn mỗi ngày" hint="Tối đa một lần mỗi ngày, khi có thẻ đến hạn. Chỉ nhắc khi app đang mở hoặc nằm ở khay hệ thống.">
          {settings.reminder === "on" && <input className="field time" type="time" aria-label="Giờ nhắc ôn" value={settings.reminder_time} onChange={(e) => e.target.value && set("reminder_time", e.target.value)} />}
          {onOff("reminder", "Nhắc ôn mỗi ngày")}
        </Row>
      </section>
      <VoiceSection />
      <section>
        <Head title="Windows" />
        <Row name="Đóng cửa sổ thì thu xuống khay" hint="App vẫn chạy để nhắc ôn. Thoát hẳn bằng nút phải chuột trên biểu tượng ở khay.">
          <Switch label="Đóng cửa sổ thì thu xuống khay" on={settings.tray === "on"} onChange={(on) => windows("tray", on)} />
        </Row>
        <Row name="Mở cùng Windows" hint={settings.tray === "on" ? "App nằm sẵn ở khay, không hiện cửa sổ." : "Bật thêm dòng trên nếu muốn app nằm sẵn ở khay."}>
          <Switch label="Mở cùng Windows" on={settings.autostart === "on"} onChange={(on) => windows("autostart", on)} />
        </Row>
      </section>
      <section>
        <Head title="Cửa sổ nhỏ" />
        <Row
          name="Kiểu"
          hint={
            <>
              Mở khi đang học bằng <Key of="mini" />. Video YouTube không có dải ngang.
            </>
          }
        >
          <Segmented label="Kiểu cửa sổ nhỏ" value={settings.mini_style as MiniStyle} onChange={(v) => set("mini_style", v)} options={[["strip", "Dải ngang"], ["square", "Vuông"], ["wide", "Rộng"]]} />
        </Row>
        <Row name="Luôn nằm trên cửa sổ khác">{onOff("mini_on_top", "Cửa sổ nhỏ luôn nằm trên cửa sổ khác")}</Row>
      </section>
    </div>
  );
}

function ModelsTab() {
  return (
    <section>
      <Head title="Từ điển và mô hình" note="App tự tải ngầm từ lần mở đầu. Tải một lần, sau đó dùng không cần mạng." />
      <ModelRows />
    </section>
  );
}

function Keys() {
  const { set } = useSettings();
  const keys = useKeymap();
  const [recording, setRecording] = useState<Action | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);

  const press = (action: Action, e: ReactKeyboardEvent) => {
    if (recording !== action) return;
    e.preventDefault();
    e.stopPropagation();
    const key = combo(e.nativeEvent);
    if (!key) return;
    setRecording(null);
    if (key === "Escape") return;
    const wrong = clash(keys, action, key);
    if (wrong) return setNote({ text: wrong, bad: true });
    const own = Object.fromEntries(Object.entries({ ...keys, [action]: key }).filter(([a, k]) => ACTIONS[a as Action][1] !== k));
    set("shortcuts", JSON.stringify(own));
    setNote({ text: `Đã đổi phím cho “${ACTIONS[action][0]}”.` });
  };

  return (
    <section>
      <Head
        title="Phím tắt"
        end={
          <button
            className="btn btn-quiet sm"
            type="button"
            onClick={() => {
              set("shortcuts", "{}");
              setNote({ text: "Đã khôi phục phím mặc định." });
            }}
          >
            <Icon name="replay" />
            Khôi phục mặc định
          </button>
        }
      />
      <p className={`note${note?.bad ? " bad" : ""}`} role="status">
        {recording ? `Nhấn phím mới cho “${ACTIONS[recording][0]}”. Esc để huỷ.` : (note?.text ?? "Bấm vào một phím rồi nhấn phím mới.")}
      </p>
      <ul className="keys" aria-label="Phím đổi được">
        {(Object.keys(ACTIONS) as Action[]).map((a) => (
          <li className="row" key={a}>
            <b className="what">{ACTIONS[a][0]}</b>
            <button
              className="key-pick"
              type="button"
              aria-label={`Đổi phím cho ${ACTIONS[a][0]}, đang là ${shown(keys[a]).join(" ")}`}
              onClick={() => setRecording(recording === a ? null : a)}
              onKeyDown={(e) => press(a, e)}
              onKeyUp={(e) => e.preventDefault()}
              onBlur={() => setRecording((r) => (r === a ? null : r))}
            >
              {recording === a ? <em>Nhấn phím mới</em> : shown(keys[a]).map((k) => <kbd key={k}>{k}</kbd>)}
            </button>
          </li>
        ))}
      </ul>
      <div className="more-keys">
        <Head title="Phím cố định" note="Không đổi được." />
        <ul className="keys">
          <li className="row">
            <b className="what">Chấm thẻ khi ôn tập</b>
            <span className="acts">
              {[1, 2, 3, 4].map((k) => (
                <kbd key={k}>{k}</kbd>
              ))}
            </span>
          </li>
          <li className="row">
            <b className="what">Đóng ô tra từ, hộp thoại</b>
            <kbd>Esc</kbd>
          </li>
        </ul>
      </div>
    </section>
  );
}

const BACKUP = [{ name: "Sao lưu Torii", extensions: ["sqlite"] }];

function Data({ info }: { info: DataInfo | null }) {
  const toast = useToast();
  const { reload } = useSettings();
  const [restoreFrom, setRestoreFrom] = useState<string | null>(null);
  const tell = (e: unknown) => toast(errorText(e));

  const backup = async () => {
    if (!inTauri) return toast("Chỉ dùng được trong app Torii");
    const to = await saveDialog({ title: "Lưu bản sao lưu", defaultPath: `torii-backup-${new Date().toISOString().slice(0, 10)}.sqlite`, filters: BACKUP });
    if (to) await api.exportBackup(to).then(() => toast("Đã xuất bản sao lưu"), tell);
  };
  const pickRestore = async () => {
    if (!inTauri) return toast("Chỉ dùng được trong app Torii");
    const from = await openDialog({ title: "Chọn bản sao lưu", multiple: false, filters: BACKUP });
    if (typeof from === "string") setRestoreFrom(from);
  };
  const restore = async (from: string) => {
    setRestoreFrom(null);
    try {
      await api.restoreBackup(from);
      toast("Đã khôi phục dữ liệu");
      api.followWindows().catch(tell);
      location.hash = "#/home";
    } catch (e) {
      tell(e);
    }
    reload();
  };

  return (
    <>
      <section>
        <Head title="Dữ liệu trên máy" />
        <Row name="Thư mục lưu" hint={<span className="path">{info?.dataDir}</span>}>
          <button className="btn btn-quiet" type="button" onClick={() => api.openDataDir().catch(tell)}>
            <Icon name="folder" />
            Mở thư mục
          </button>
        </Row>
        <Row name="Sao lưu" hint="Gồm từ đã lưu, lịch ôn, cài đặt và thư viện. File video không nằm trong bản sao lưu.">
          <div className="acts">
            <button className="btn btn-quiet" type="button" onClick={backup}>
              Xuất
            </button>
            <button className="btn btn-quiet" type="button" onClick={pickRestore}>
              Nhập
            </button>
          </div>
        </Row>
        <Row name="Nhật ký lỗi" hint="Gửi file torii.log khi báo lỗi.">
          <button className="btn btn-quiet" type="button" onClick={() => api.openLogs().catch(tell)}>
            <Icon name="text" />
            Mở nhật ký
          </button>
        </Row>
        <Row name="Góp ý" hint="Muốn có thêm tính năng hay gặp lỗi thì viết ở đây. Trang mở trong trình duyệt.">
          <button className="btn btn-quiet" type="button" onClick={() => api.openFeedback().catch(() => toast("Chưa mở được trình duyệt. Bạn vào torii-app-lovat.vercel.app/gop-y nhé"))}>
            <Icon name="edit" />
            Viết góp ý
          </button>
        </Row>
      </section>
      <section className="credits-block">
        <Head title="Nguồn dữ liệu và giấy phép" note={info && `Torii ${info.version}`} />
        <ul className="credits small">
          <li>
            <b>JMdict</b> của Electronic Dictionary Research and Development Group, dùng theo giấy phép CC BY-SA 4.0.
          </li>
          <li>
            <b>Âm Hán Việt</b> từ trường kVietnamese của cơ sở dữ liệu Unihan (Unicode).
          </li>
          <li>
            <b>UniDic</b> qua Lindera để tách từ. <b>FFmpeg</b> (LGPL) để đọc video.
          </li>
          <li>
            <b>Cohere Transcribe 2</b> (Nano và 2B) của Cohere Labs (Apache 2.0, bản ONNX của ryusei-46) và <b>Silero VAD</b> (MIT) để tạo phụ đề, chạy bằng <b>ONNX Runtime</b> (MIT). <b>Hy-MT2</b> của Tencent (Apache 2.0) để dịch máy, chạy bằng <b>llama.cpp</b> (MIT).
          </li>
          <li>
            <b>VOICEVOX CORE</b> (MIT) cho giọng đọc. Mỗi giọng có điều khoản riêng và được ghi tên khi đọc, ví dụ VOICEVOX:四国めたん.
          </li>
          <li>
            <b>PDFium</b> (BSD-3-Clause) để đọc chữ trong PDF. Video YouTube phát bằng trình phát nhúng của YouTube, không tải về máy.
          </li>
          <li>
            Phông chữ <b>Bricolage Grotesque</b>, <b>JetBrains Mono</b>, <b>BIZ UDPGothic</b>, <b>BIZ UDPMincho</b> và <b>Be Vietnam Pro</b>, giấy phép SIL Open Font.
          </li>
        </ul>
      </section>
      {restoreFrom && (
        <Confirm
          title="Thay dữ liệu hiện tại bằng bản sao lưu?"
          body="Thư viện, từ đã lưu, lịch ôn và cài đặt hiện tại sẽ được thay bằng nội dung trong file sao lưu. Nên xuất một bản trước nếu chưa chắc."
          yes="Thay dữ liệu"
          no="Huỷ"
          onYes={() => restore(restoreFrom)}
          onNo={() => setRestoreFrom(null)}
        />
      )}
    </>
  );
}

/** Tabs with something in them. A tab appears when its first choice does something. */
const READY: SettingsTab[] = ["look", "subtitles", "learning", "models", "keys", "data"];

export function SettingsScreen({ tab }: { tab: SettingsTab }) {
  const [info, setInfo] = useState<DataInfo | null>(null);
  useEffect(() => {
    api.dataInfo().then(setInfo, () => {});
  }, []);
  return (
    <main className="page settings">
      <h1>Cài đặt</h1>
      <div className="tabs" role="tablist" aria-label="Mục cài đặt">
        {READY.map((t) => (
          <a key={t} className="tab" role="tab" id={`tab-${t}`} aria-selected={t === tab} aria-controls="tab-panel" href={href({ name: "settings", tab: t })}>
            {SETTINGS_TABS[t]}
          </a>
        ))}
      </div>
      <div className="panels" role="tabpanel" id="tab-panel" aria-labelledby={`tab-${tab}`}>
        {tab === "look" && <Look />}
        {tab === "subtitles" && <Subtitles />}
        {tab === "learning" && <Learning />}
        {tab === "models" && <ModelsTab />}
        {tab === "keys" && <Keys />}
        {tab === "data" && <Data info={info} />}
      </div>
    </main>
  );
}
