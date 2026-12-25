import { useState } from "react";
import { api, errorText } from "../api";
import type { Importer } from "../App";
import { AddSource } from "../components/AddSource";
import { Segmented } from "../components/Controls";
import { Cover } from "../components/Cover";
import { Empty, Failed, Loading } from "../components/State";
import { Icon } from "../Icons";
import { fmtTime } from "../lib";
import { KIND, percent, studiedWhen, subsLabel, useLibrary } from "../library";
import { matches } from "../text";
import type { Kind, LibraryItem } from "../types";
import { Confirm, href, useToast } from "../ui";

/** One Source as a row: cover, name, where the learner is, Saved words. */
export function SourceRow({ item, onDelete }: { item: LibraryItem; onDelete?: () => void }) {
  const done = percent(item);
  return (
    <li className="source">
      <a className="source-link" href={href({ name: "study", id: item.id })}>
        <Cover item={item} />
        <span className="source-name">
          <b lang="ja">{item.title}</b>
          <span className="muted small">
            {[KIND[item.kind].label, item.durationMs && fmtTime(item.durationMs), subsLabel(item)].filter(Boolean).join(" · ")}
          </span>
        </span>
        <span className="source-progress">
          <span className="num">{item.progressIdx == null ? "Chưa học" : `Câu ${item.progressIdx + 1} / ${item.lineCount}`}</span>
          <span className="meter" role="progressbar" aria-label="Đã học" aria-valuenow={done} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${done}%` }} />
          </span>
        </span>
        <span className="source-words">
          <b>{item.savedCount}</b> <span className="muted small">từ</span>
        </span>
        <span className="source-when muted small">{studiedWhen(item.lastStudiedAt)}</span>
      </a>
      {onDelete && (
        <button className="icon-btn" type="button" title="Xoá khỏi thư viện" aria-label={`Xoá ${item.title} khỏi thư viện`} onClick={onDelete}>
          <Icon name="trash" />
        </button>
      )}
    </li>
  );
}

const KINDS: [Kind | "all", string][] = [["all", "Tất cả"], ["localVideo", "Video"], ["youtube", "YouTube"], ["pdf", "PDF"], ["text", "Văn bản"]];

export function LibraryScreen({ importer }: { importer: Importer }) {
  const { home, error, reload } = useLibrary();
  const toast = useToast();
  const [kind, setKind] = useState<Kind | "all">("all");
  const [query, setQuery] = useState("");
  const [deleting, setDeleting] = useState<LibraryItem | null>(null);

  const remove = async (l: LibraryItem) => {
    setDeleting(null);
    try {
      await api.deleteSource(l.id);
      toast(`Đã xoá ${l.title}. Từ đã lưu vẫn còn.`);
      reload();
    } catch (e) {
      toast(errorText(e));
    }
  };

  const all = home?.library ?? [];
  const found = all.filter((l) => (kind === "all" || l.kind === kind) && matches(query, l.title));
  return (
    <main className="page">
      <h1>Thư viện</h1>
      <AddSource importer={importer} />
      {error && !home ? (
        <Failed error={error} next={<button className="btn btn-quiet" type="button" onClick={reload}>Thử lại</button>} />
      ) : !home ? (
        <Loading>Đang mở thư viện</Loading>
      ) : all.length === 0 ? (
        <Empty icon="shelf" title="Thư viện còn trống">
          Dán một link YouTube, chọn file hoặc dán văn bản ở trên. Bài đầu tiên sẽ nằm ở đây.
        </Empty>
      ) : (
        <section>
          <div className="filters">
            <Segmented label="Loại bài" value={kind} options={KINDS} onChange={setKind} />
            <label className="find">
              <Icon name="search" />
              <input type="search" aria-label="Tìm bài theo tên" placeholder="Tìm theo tên" value={query} onChange={(e) => setQuery(e.target.value)} />
            </label>
          </div>
          {found.length > 0 ? (
            <ul className="sources" aria-label="Thư viện">
              {found.map((l) => (
                <SourceRow key={l.id} item={l} onDelete={() => setDeleting(l)} />
              ))}
            </ul>
          ) : (
            <Empty
              icon="search"
              title="Không có bài nào khớp"
              action={
                <button
                  className="btn btn-quiet"
                  type="button"
                  onClick={() => {
                    setKind("all");
                    setQuery("");
                  }}
                >
                  Hiện tất cả
                </button>
              }
            >
              Thử tên khác hoặc bỏ bớt bộ lọc.
            </Empty>
          )}
        </section>
      )}
      {deleting && (
        <Confirm
          title={`Xoá “${deleting.title}” khỏi thư viện?`}
          body="Phụ đề, bản dịch và tiến độ của bài sẽ bị xoá. Từ đã lưu và thẻ ôn vẫn được giữ. File gốc trên máy không bị đụng tới."
          yes="Xoá"
          no="Giữ lại"
          onYes={() => remove(deleting)}
          onNo={() => setDeleting(null)}
        />
      )}
    </main>
  );
}
