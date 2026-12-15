import { useCallback, useEffect, useState } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { api, errorText, inTauri } from "../api";
import type { Importer } from "../App";
import { SUBTITLE_EXTS, VIDEO_EXTS } from "../exts";
import { Icon } from "../Icons";
import type { Home as HomeData, LibraryItem, Origin } from "../types";
import { Confirm, href, useToast } from "../ui";

const ORIGIN_JA: Record<Origin, string> = { embedded: "Nhật có sẵn trong video", file: "Nhật từ file", youtube: "Nhật từ YouTube", whisper: "Nhật tạo bằng Whisper", machine: "Nhật" };
const ORIGIN_VI: Record<Origin, string> = { embedded: "Việt có sẵn", file: "Việt từ file", youtube: "Việt từ YouTube", whisper: "Việt", machine: "Việt dịch máy" };

export const subsLabel = (l: Pick<LibraryItem, "jaOrigin" | "viOrigin">) =>
  [l.jaOrigin ? ORIGIN_JA[l.jaOrigin] : "Chưa có phụ đề Nhật", l.viOrigin ? ORIGIN_VI[l.viOrigin] : "chưa có bản Việt"].join(" · ");

function when(iso: string | null) {
  if (!iso) return "Chưa học";
  const d = new Date(iso);
  const today = new Date();
  const days = Math.round((new Date(today.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 86_400_000);
  if (days <= 0) return "Hôm nay";
  if (days === 1) return "Hôm qua";
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const pct = (l: LibraryItem) => (l.lineCount && l.progressIdx != null ? Math.round(((l.progressIdx + 1) / l.lineCount) * 100) : 0);

async function chooseFiles(importer: Importer) {
  if (!inTauri) {
    importer.open(["mau.mp4"]);
    return;
  }
  const picked = await openDialog({
    multiple: true,
    title: "Chọn video và phụ đề",
    filters: [
      { name: "Video và phụ đề", extensions: [...VIDEO_EXTS, ...SUBTITLE_EXTS] },
      { name: "Video", extensions: VIDEO_EXTS },
      { name: "Phụ đề", extensions: SUBTITLE_EXTS },
    ],
  });
  if (picked) importer.open(Array.isArray(picked) ? picked : [picked]);
}

function OpenBox({ importer, first }: { importer: Importer; first?: boolean }) {
  return (
    <div className="open-source">
      <div className={`drop${first ? " drop-first" : ""}`} role="group" aria-label="Mở video">
        <ul className="src-kinds" aria-label="Loại nguồn hỗ trợ">
          <li className="k-vid">
            <span className="src-ico">
              <Icon name="film" />
            </span>
            <span>
              <b>Video trên máy</b>
              <small>.mp4 .mkv .webm .mov + phụ đề .srt .ass .vtt</small>
            </span>
          </li>
        </ul>
        <span className="drop-hint">Kéo thả video cùng file phụ đề Nhật (và Việt nếu có) vào cửa sổ</span>
        <span className="drop-or">hoặc</span>
        <button className="btn btn-primary" type="button" onClick={() => chooseFiles(importer)} disabled={!!importer.busy}>
          <Icon name="folder" />
          Chọn file
        </button>
      </div>
      {importer.error && (
        <p className="field-err" role="alert">
          <Icon name="info" />
          <span>{importer.error}</span>
        </p>
      )}
      <p className="muted small soon-note">Link YouTube, PDF và văn bản dán vào sẽ có ở các bản sau.</p>
    </div>
  );
}

function Welcome({ importer, hasDictionary }: { importer: Importer; hasDictionary: boolean }) {
  return (
    <main className="screen screen-home">
      <div className="home">
        <header className="home-head welcome-head">
          <h1>Chào bạn, mình học tiếng Nhật từ thứ bạn thích xem nhé</h1>
          <p className="muted">Đưa vào một video có phụ đề tiếng Nhật. App tách câu, thêm furigana, tô ngữ pháp và giúp bạn lưu từ để ôn.</p>
        </header>
        <ol className="steps3">
          <li>
            <span className="src-ico k-vid">
              <Icon name="film" />
            </span>
            <b>1. Đưa video vào</b>
            <span className="muted small">File video trên máy kèm phụ đề tiếng Nhật, thêm phụ đề tiếng Việt nếu có.</span>
          </li>
          <li>
            <span className="src-ico k-yt">
              <Icon name="bookmark" />
            </span>
            <b>2. Học từng câu</b>
            <span className="muted small">Bấm một từ để tra, lưu từ kèm đúng câu và thời điểm bạn gặp nó.</span>
          </li>
          <li>
            <span className="src-ico k-pdf">
              <Icon name="cards" />
            </span>
            <b>3. Ôn mỗi ngày</b>
            <span className="muted small">Thẻ đến hạn tự hiện, mỗi thẻ mở lại câu gốc để nghe lại.</span>
          </li>
        </ol>
        <OpenBox importer={importer} first />
        <section className="home-grid">
          <article className="panel">
            <h2 className="h-ico">
              <Icon name="chip" />
              Chuẩn bị trên máy bạn
            </h2>
            <ul className="check-list">
              <li className={hasDictionary ? "done" : ""}>{hasDictionary ? "Từ điển JMdict và Hán Việt đã có sẵn" : "Chưa có từ điển: tra từ sẽ chỉ hiện cách đọc"}</li>
              <li className="done">Lưu từ và ôn tập dùng được ngay, không cần mạng</li>
              <li>Tạo phụ đề cho video không có sẵn và dịch máy sang tiếng Việt: có ở bản sau</li>
            </ul>
          </article>
          <article className="panel empty-panel">
            <h2 className="h-ico">
              <Icon name="cards" />
              Ôn tập hôm nay
            </h2>
            <p className="muted">
              Chưa có thẻ nào. Khi bạn bấm <b>Lưu từ</b> lúc học, từ đó sẽ thành thẻ ôn ở đây.
            </p>
          </article>
        </section>
      </div>
    </main>
  );
}

export function Home({ importer }: { importer: Importer }) {
  const [data, setData] = useState<HomeData | null>(null);
  const [hasDict, setHasDict] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<LibraryItem | null>(null);
  const toast = useToast();

  const load = useCallback(() => {
    api.home().then(setData, (e) => setError(errorText(e)));
  }, []);
  useEffect(() => {
    load();
    api.dataInfo().then((d) => setHasDict(d.hasDictionary), () => {});
  }, [load]);

  if (error)
    return (
      <main className="screen screen-home">
        <div className="home">
          <p className="field-err" role="alert">
            <Icon name="info" />
            <span>{error}</span>
          </p>
        </div>
      </main>
    );
  if (!data) return <main className="screen screen-home" aria-busy="true" />;
  if (data.library.length === 0) return <Welcome importer={importer} hasDictionary={hasDict} />;

  const current = data.library.find((l) => l.lastStudiedAt) ?? data.library[0];
  const remove = async (l: LibraryItem) => {
    setDeleting(null);
    try {
      await api.deleteSource(l.id);
      toast(`Đã xoá ${l.title}. Từ đã lưu vẫn còn.`);
      load();
    } catch (e) {
      toast(errorText(e));
    }
  };

  return (
    <main className="screen screen-home">
      <div className="home">
        <header className="home-head">
          <h1>Hôm nay học gì?</h1>
          <p className="muted">Mở video mới, hoặc tiếp tục bài đang dở.</p>
        </header>

        <OpenBox importer={importer} />

        <section className="home-grid">
          <article className="panel continue">
            <h2 className="h-ico">
              <Icon name="bookmark" />
              {current.lastStudiedAt ? "Đang học dở" : "Mới thêm"}
            </h2>
            <a className="continue-item" href={href({ name: "study", id: current.id })}>
              <span className="thumb" aria-hidden="true">
                <Icon name="film" className="ico big" />
              </span>
              <span className="continue-text">
                <span className="t-title" lang="ja">
                  {current.title}
                </span>
                <span className="muted small">
                  Video · câu {(current.progressIdx ?? -1) + 1} / {current.lineCount}
                </span>
                <span className="meter" aria-label={`Đã học ${pct(current)}%`}>
                  <span style={{ width: `${pct(current)}%` }} />
                </span>
              </span>
              <span className="btn btn-primary">{current.lastStudiedAt ? "Học tiếp" : "Bắt đầu"}</span>
            </a>
          </article>

          <article className="panel due">
            <div className="due-head">
              <h2 className="h-ico">
                <Icon name="cards" />
                Ôn tập hôm nay
              </h2>
              {data.dueCount > 0 && <span className="tag tag-orange">{data.dueCount} thẻ đến hạn</span>}
            </div>
            {data.dueCount > 0 ? (
              <>
                <p className="muted small">Mỗi thẻ mở lại đúng câu bạn đã gặp từ đó.</p>
                <ul className="due-words" lang="ja">
                  {data.dueWords.map((w) => (
                    <li key={w}>
                      <span className="hl hl-orange">{w}</span>
                    </li>
                  ))}
                  {data.dueCount > data.dueWords.length && <li className="more">+{data.dueCount - data.dueWords.length}</li>}
                </ul>
                <a className="btn btn-secondary" href={href({ name: "review" })}>
                  Ôn ngay
                </a>
              </>
            ) : (
              <p className="muted">Không có thẻ nào đến hạn. Lưu thêm từ khi học, thẻ sẽ hiện ở đây.</p>
            )}
          </article>
        </section>

        <section className="library">
          <div className="lib-head">
            <h2 className="h-ico">
              <Icon name="shelf" />
              Thư viện
            </h2>
          </div>
          <table className="lib-table">
            <thead>
              <tr>
                <th scope="col">Nguồn</th>
                <th scope="col">Loại</th>
                <th scope="col">Phụ đề / bản dịch</th>
                <th scope="col" className="num">
                  Từ đã lưu
                </th>
                <th scope="col">Tiến độ</th>
                <th scope="col">Lần học cuối</th>
                <th scope="col">
                  <span className="sr-only">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.library.map((l) => (
                <tr key={l.id}>
                  <td>
                    <a href={href({ name: "study", id: l.id })} lang="ja">
                      {l.title}
                    </a>
                  </td>
                  <td>
                    <span className="tag tag-src">
                      <Icon name="film" />
                      Video
                    </span>
                  </td>
                  <td className="muted">{subsLabel(l)}</td>
                  <td className="num">{l.savedCount}</td>
                  <td>
                    <span className="meter" aria-label={`${pct(l)}%`}>
                      <span style={{ width: `${pct(l)}%` }} />
                    </span>
                  </td>
                  <td className="muted">{when(l.lastStudiedAt)}</td>
                  <td>
                    <button className="icon-btn sm" type="button" aria-label={`Xoá ${l.title} khỏi thư viện`} onClick={() => setDeleting(l)}>
                      <Icon name="trash" className="" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
      {deleting && (
        <Confirm
          title={`Xoá "${deleting.title}" khỏi thư viện?`}
          body="Phụ đề, bản dịch và tiến độ của bài sẽ bị xoá. Từ đã lưu và thẻ ôn vẫn được giữ. File video gốc trên máy không bị đụng tới."
          yes="Xoá"
          no="Giữ lại"
          onYes={() => remove(deleting)}
          onNo={() => setDeleting(null)}
        />
      )}
    </main>
  );
}
