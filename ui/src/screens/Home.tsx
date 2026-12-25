import type { Importer } from "../App";
import { AddSource } from "../components/AddSource";
import { Head } from "../components/Controls";
import { Cover } from "../components/Cover";
import { JaLine } from "../components/JaLine";
import { Failed, Loading } from "../components/State";
import { Icon } from "../Icons";
import { fmtTime } from "../lib";
import { percent, useLibrary } from "../library";
import type { Home as HomeData } from "../types";
import { href } from "../ui";
import { SourceRow } from "./Library";

function Welcome({ importer }: { importer: Importer }) {
  return (
    <main className="page welcome">
      <h1>Học tiếng Nhật từ thứ bạn thích xem</h1>
      <p className="lead">
        Đưa vào một video, một file PDF hay một đoạn văn. Fukikae tách từng câu, thêm furigana, dịch sang tiếng Việt và giữ lại những từ bạn muốn nhớ.
      </p>
      <AddSource importer={importer} />
      <p className="muted">Hoặc kéo thả video kèm phụ đề .srt, .ass, .vtt vào cửa sổ này. Video chưa có phụ đề tiếng Nhật thì app tự nghe và tạo.</p>
      <ul className="points">
        <li>
          <b>Xem từng câu</b>
          <span className="muted">Câu tiếng Nhật chạy theo video, bản tiếng Việt ngay bên dưới. Câu do máy dịch luôn có nhãn.</span>
        </li>
        <li>
          <b>Bấm để tra</b>
          <span className="muted">Cách đọc, âm Hán Việt và nghĩa hiện ngay, không cần mạng.</span>
        </li>
        <li>
          <b>Lưu để ôn</b>
          <span className="muted">Mỗi thẻ ôn mở lại đúng câu bạn đã gặp từ đó.</span>
        </li>
      </ul>
      <p className="muted small">Lần đầu mở app, Fukikae tự tải ngầm những phần còn lại: từ điển, bộ xử lý video và YouTube trước (khoảng 170 MB), rồi tới phần tạo phụ đề, dịch và giọng đọc (khoảng 1,8 GB). Phần nào chưa xong app sẽ báo. Bạn không phải cài gì thêm.</p>
    </main>
  );
}

/** The Line the learner stopped at, over the cover of its Source. */
function Continue({ data }: { data: HomeData }) {
  const last = data.library[0];
  const line = data.current;
  const started = last.lastStudiedAt !== null;
  const video = last.kind === "localVideo" || last.kind === "youtube";
  return (
    <section className="hero" aria-label={started ? "Học tiếp" : "Bài mới nhất"}>
      {last.cover && <Cover item={last} className="hero-cover" />}
      <p className="hero-cap">{started ? "Bạn đang dừng ở câu này" : "Bài mới nhất, chưa học"}</p>
      {line ? (
        <>
          <p className="hero-ja ja" lang="ja">
            <JaLine ja={line.ja} words={line.words} />
          </p>
          {line.vi && (
            <p className="hero-vi">
              {line.vi.text} {line.vi.machine && <span className="mt-flag">Dịch máy</span>}
            </p>
          )}
        </>
      ) : (
        <p className="hero-ja ja" lang="ja">
          {last.title}
        </p>
      )}
      <div className="hero-go">
        <a className="btn btn-primary lg" href={href({ name: "study", id: last.id, line: started ? line?.id : undefined })}>
          <Icon name="play" />
          {started ? "Học tiếp" : "Bắt đầu học"}
        </a>
        <span className="hero-from">
          <b lang="ja">{last.title}</b>
          <span className="muted small">
            {started
              ? `Câu ${(last.progressIdx ?? 0) + 1} / ${last.lineCount}${video && line ? `, dừng ở ${fmtTime(line.startMs)}` : ""}, đã học ${percent(last)}%`
              : `${last.lineCount} câu`}
          </span>
        </span>
      </div>
    </section>
  );
}

function DueToday({ data }: { data: HomeData }) {
  return (
    <section>
      <Head
        title="Ôn hôm nay"
        end={
          data.dueCount > 0 && (
            <a className="more" href={href({ name: "review" })}>
              Ôn {data.dueCount} thẻ <Icon name="arrow" />
            </a>
          )
        }
      />
      {data.dueCount > 0 ? (
        <ul className="due-words">
          {data.dueWords.map((w) => (
            <li key={`${w.lemma} ${w.reading}`}>
              <b className="ja" lang="ja">
                <ruby>
                  {w.lemma}
                  {w.reading !== w.lemma && <rt>{w.reading}</rt>}
                </ruby>
              </b>
              {w.example && (
                <span className="muted ja" lang="ja">
                  {w.example}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted all-done">Đã ôn xong. Từ bạn lưu khi học sẽ hiện ở đây khi đến lúc ôn.</p>
      )}
    </section>
  );
}

export function Home({ importer }: { importer: Importer }) {
  const { home, error, reload } = useLibrary();
  if (!home)
    return (
      <main className="page">
        {error ? <Failed error={error} next={<button className="btn btn-quiet" type="button" onClick={reload}>Thử lại</button>} /> : <Loading>Đang mở Fukikae</Loading>}
      </main>
    );
  if (home.library.length === 0) return <Welcome importer={importer} />;
  return (
    <main className="page home">
      <h1 className="sr-only">Trang chủ</h1>
      <Continue data={home} />
      <AddSource importer={importer} />
      <DueToday data={home} />
      <section>
        <Head
          title="Thư viện"
          end={
            <a className="more" href={href({ name: "library" })}>
              Xem tất cả <Icon name="arrow" />
            </a>
          }
        />
        <ul className="sources" aria-label="Bài gần đây">
          {home.library.slice(0, 4).map((l) => (
            <SourceRow key={l.id} item={l} />
          ))}
        </ul>
      </section>
    </main>
  );
}
