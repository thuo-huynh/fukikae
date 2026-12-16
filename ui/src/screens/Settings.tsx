import { useEffect, useState } from "react";
import { open as openDialog, save as saveDialog } from "@tauri-apps/plugin-dialog";
import { api, errorText, inTauri } from "../api";
import { Icon } from "../Icons";
import { ModelRows } from "../components/Models";
import type { DataInfo } from "../types";
import { Confirm, useSettings, useToast } from "../ui";

function Seg({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

const KEYS: [string[], string][] = [
  [["Space"], "Phát / dừng"],
  [["A", "D"], "Câu trước / câu sau"],
  [["R"], "Nghe lại câu"],
  [["F"], "Bật tắt furigana"],
  [["V"], "Đổi kiểu phụ đề bên phải"],
  [["1", "2", "3", "4"], "Chấm thẻ khi ôn tập"],
  [["Esc"], "Đóng cửa sổ tra từ"],
];

export function SettingsScreen() {
  const { settings, set } = useSettings();
  const toast = useToast();
  const [info, setInfo] = useState<DataInfo | null>(null);
  const [restoreFrom, setRestoreFrom] = useState<string | null>(null);
  useEffect(() => {
    api.dataInfo().then(setInfo, () => {});
  }, []);

  const exportData = async () => {
    if (!inTauri) return toast("Chỉ dùng được trong app Fukikae");
    const to = await saveDialog({ title: "Lưu bản sao lưu", defaultPath: `fukikae-backup-${new Date().toISOString().slice(0, 10)}.sqlite`, filters: [{ name: "Sao lưu Fukikae", extensions: ["sqlite"] }] });
    if (!to) return;
    try {
      await api.exportBackup(to);
      toast("Đã xuất bản sao lưu");
    } catch (e) {
      toast(errorText(e));
    }
  };
  const pickRestore = async () => {
    if (!inTauri) return toast("Chỉ dùng được trong app Fukikae");
    const from = await openDialog({ title: "Chọn bản sao lưu", multiple: false, filters: [{ name: "Sao lưu Fukikae", extensions: ["sqlite"] }] });
    if (typeof from === "string") setRestoreFrom(from);
  };
  const restore = async (from: string) => {
    setRestoreFrom(null);
    try {
      await api.restoreBackup(from);
      toast("Đã khôi phục dữ liệu");
      location.hash = "#/home";
    } catch (e) {
      toast(errorText(e));
    }
  };

  return (
    <main className="screen screen-settings">
      <div className="settings">
        <header className="home-head">
          <h1>Cài đặt</h1>
          <p className="muted">Mọi thứ chạy trên máy bạn, không cần mạng.</p>
        </header>
        <nav className="set-nav" aria-label="Mục cài đặt">
          {[
            ["set-look", "Hiển thị"],
            ["set-data", "Dữ liệu"],
            ["set-models", "Từ điển và mô hình"],
            ["set-keys", "Phím tắt"],
            ["set-about", "Giấy phép"],
          ].map(([id, label]) => (
            <button key={id} type="button" onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" })}>
              {label}
            </button>
          ))}
        </nav>

        <section className="panel" id="set-look" aria-labelledby="h-look">
          <h2 className="h-ico" id="h-look">
            <Icon name="eye" />
            Hiển thị
          </h2>
          <div className="set-row">
            <div>
              <b>Giao diện</b>
              <p className="muted small">Tối dịu mắt khi học buổi tối.</p>
            </div>
            <Seg label="Giao diện" value={settings.theme} onChange={(v) => set("theme", v)} options={[["light", "Sáng"], ["dark", "Tối"], ["system", "Theo máy"]]} />
          </div>
          <div className="set-row">
            <div>
              <b>Cỡ chữ tiếng Nhật</b>
              <p className="muted small">Áp dụng cho câu đang học.</p>
            </div>
            <Seg label="Cỡ chữ" value={settings.ja_size} onChange={(v) => set("ja_size", v)} options={[["m", "Vừa"], ["l", "Lớn"], ["xl", "Rất lớn"]]} />
          </div>
          <div className="set-row">
            <div>
              <b>Mặc định khi mở bài</b>
              <p className="muted small">Bật sẵn furigana và tô ngữ pháp.</p>
            </div>
            <div className="toggles">
              <button className="chip-toggle" type="button" aria-pressed={settings.default_furigana === "on"} onClick={() => set("default_furigana", settings.default_furigana === "on" ? "off" : "on")}>
                Furigana
              </button>
              <button className="chip-toggle" type="button" aria-pressed={settings.default_roles === "on"} onClick={() => set("default_roles", settings.default_roles === "on" ? "off" : "on")}>
                Tô ngữ pháp
              </button>
            </div>
          </div>
        </section>

        <section className="panel" id="set-data" aria-labelledby="h-data">
          <h2 className="h-ico" id="h-data">
            <Icon name="folder" />
            Dữ liệu
          </h2>
          <div className="set-row">
            <div>
              <b>Thư mục lưu</b>
              <p className="muted small path">{info?.dataDir}</p>
            </div>
            <button className="btn btn-quiet sm" type="button" onClick={() => api.openDataDir().catch((e) => toast(errorText(e)))}>
              Mở thư mục
            </button>
          </div>
          <div className="set-row">
            <div>
              <b>Nhật ký lỗi</b>
              <p className="muted small">Các bước app đã chạy và lỗi gặp phải, trong file fukikae.log. Gửi file này khi báo lỗi.</p>
            </div>
            <button className="btn btn-quiet sm" type="button" onClick={() => api.openLogs().catch((e) => toast(errorText(e)))}>
              Mở thư mục nhật ký
            </button>
          </div>
          <div className="set-row">
            <div>
              <b>Sao lưu</b>
              <p className="muted small">Xuất từ đã lưu, lịch ôn và thư viện ra một file để chuyển máy. File video không nằm trong bản sao lưu.</p>
            </div>
            <div className="toggles">
              <button className="btn btn-quiet sm" type="button" onClick={exportData}>
                Xuất
              </button>
              <button className="btn btn-quiet sm" type="button" onClick={pickRestore}>
                Nhập
              </button>
            </div>
          </div>
        </section>

        <section className="panel" id="set-models" aria-labelledby="h-models">
          <h2 className="h-ico" id="h-models">
            <Icon name="chip" />
            Từ điển và mô hình
          </h2>
          <ul className="model-list">
            <li>
              <span className="src-ico k-dict">
                <Icon name="book" />
              </span>
              <div className="model-text">
                <b>Từ điển JMdict + Hán Việt</b>
                <span className="muted small">Đi kèm app</span>
              </div>
              {info?.hasDictionary ? <span className="state ok-state">Sẵn sàng</span> : <span className="state off-state">Chưa có</span>}
            </li>
            <ModelRows />
          </ul>
        </section>

        <section className="panel" id="set-keys" aria-labelledby="h-keys">
          <h2 className="h-ico" id="h-keys">
            <Icon name="key" />
            Phím tắt
          </h2>
          <dl className="keys">
            {KEYS.map(([keys, what]) => (
              <div key={what}>
                <dt>
                  {keys.map((k) => (
                    <kbd key={k}>{k}</kbd>
                  ))}
                </dt>
                <dd>{what}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="panel" id="set-about" aria-labelledby="h-about">
          <h2 className="h-ico" id="h-about">
            <Icon name="info" />
            Nguồn dữ liệu và giấy phép
          </h2>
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
              <b>whisper.cpp</b> (MIT) với mô hình Whisper của OpenAI (MIT) để tạo phụ đề. <b>NLLB-200</b> của Meta (CC BY-NC 4.0) để dịch máy, chạy bằng ONNX Runtime (MIT).
            </li>
            <li>
              <b>VOICEVOX CORE</b> (MIT) cho giọng đọc. Mỗi giọng có điều khoản riêng và được ghi tên khi đọc, ví dụ VOICEVOX:四国めたん.
            </li>
            <li>
              <b>PDFium</b> (BSD-3-Clause) để đọc chữ trong PDF. Video YouTube phát bằng trình phát nhúng của YouTube, không tải về máy.
            </li>
            <li>Phông chữ Be Vietnam Pro và BIZ UDPGothic, giấy phép SIL Open Font.</li>
          </ul>
          <p className="muted small">Fukikae {info?.version}</p>
        </section>
      </div>
      {restoreFrom && (
        <Confirm
          title="Thay dữ liệu hiện tại bằng bản sao lưu?"
          body="Thư viện, từ đã lưu và lịch ôn hiện tại sẽ được thay bằng nội dung trong file sao lưu. Nên xuất một bản trước nếu chưa chắc."
          yes="Thay dữ liệu"
          no="Huỷ"
          onYes={() => restore(restoreFrom)}
          onNo={() => setRestoreFrom(null)}
        />
      )}
    </main>
  );
}
