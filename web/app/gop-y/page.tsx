import type { Metadata } from "next";
import Link from "next/link";
import { StatusBadge, When } from "../../components/board/Badge";
import { Vote } from "../../components/board/Vote";
import { call, type Row } from "../../lib/board";
import { boardPreview } from "../../lib/preview";
import { NAMELESS, STATUS, STATUSES, type Status } from "../../lib/words";

const description = "Góp ý, báo lỗi và bình chọn điều Torii nên làm tiếp. Không cần đăng nhập.";
export const metadata: Metadata = { title: "Góp ý", description, openGraph: boardPreview("Góp ý cho Torii", description, "/gop-y") };

/** A new Post has no label, so there is nothing to filter by. */
const SHOWN: Status[] = STATUSES.filter((s) => s !== "new");

type Query = Record<"q" | "trang-thai" | "xep" | "trang" | "ban", string | undefined>;

export default async function Board({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const status = SHOWN.includes(query["trang-thai"] as Status) ? (query["trang-thai"] as Status) : null;
  const top = query.xep === "nhieu";
  const page = Math.min(1000, Math.max(1, Math.floor(Number(query.trang)) || 1));
  const search = (query.q ?? "").slice(0, 100);
  const found = await call<Row[]>("list_posts", { p_search: search, p_status: status, p_top: top, p_page: page - 1 });
  const rows = found.slice(0, 30);

  /** This list with something changed; a change starts again from the first page. */
  const to = (change: Partial<Query>) => {
    const all = Object.entries({ ...query, trang: undefined, ...change }).filter((e): e is [string, string] => !!e[1]);
    return `/gop-y${all.length ? `?${new URLSearchParams(all)}` : ""}`;
  };
  const Choice = ({ on, change, children }: { on: boolean; change: Partial<Query>; children: string }) => (
    <Link href={to(change)} aria-current={on ? "true" : undefined} scroll={false}>
      {children}
    </Link>
  );
  const write = `/gop-y/moi${query.ban ? `?ban=${encodeURIComponent(query.ban)}` : ""}`;

  return (
    <div className="board">
      <div className="board-head">
        <div>
          <h1>Góp ý cho Torii</h1>
          <p className="under">Bạn muốn app có thêm gì, hoặc chỗ nào chưa chạy đúng? Viết ngay, không cần đăng nhập.</p>
        </div>
        <Link className="btn btn-primary lg" href={write}>
          Viết góp ý
        </Link>
      </div>

      <div className="filters">
        <nav className="seg" aria-label="Sắp xếp">
          <Choice on={!top} change={{ xep: undefined }}>
            Mới nhất
          </Choice>
          <Choice on={top} change={{ xep: "nhieu" }}>
            Nhiều bình chọn
          </Choice>
        </nav>
        <form className="search" action="/gop-y" role="search">
          {(["trang-thai", "xep", "ban"] as const).map((n) => query[n] && <input key={n} type="hidden" name={n} value={query[n]} />)}
          <input className="field" type="search" name="q" defaultValue={search} placeholder="Tìm góp ý" aria-label="Tìm góp ý" />
        </form>
      </div>
      <nav className="tabs" aria-label="Trạng thái">
        <Choice on={!status} change={{ "trang-thai": undefined }}>
          Tất cả
        </Choice>
        {SHOWN.map((s) => (
          <Choice key={s} on={status === s} change={{ "trang-thai": s }}>
            {STATUS[s]}
          </Choice>
        ))}
      </nav>

      {rows.length ? (
        <ul className="posts">
          {rows.map((p) => (
            <li key={p.id}>
              <Vote id={p.id} votes={p.votes} voted={p.voted} />
              <div>
                <h2>
                  <Link href={`/gop-y/${p.id}`}>{p.title}</Link>
                </h2>
                <p className="meta">
                  <StatusBadge status={p.status} />
                  <span>
                    {p.author ?? NAMELESS}, <When at={p.created_at} />
                  </span>
                  {p.comments > 0 && <span>{p.comments} bình luận</span>}
                  {p.answered && <span className="accent">Torii đã trả lời</span>}
                  {p.hidden && <span>Đang ẩn</span>}
                </p>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="empty">
          <h2>{search ? `Không tìm thấy “${search}”` : status ? "Chưa có bài nào ở đây" : "Chưa có góp ý nào"}</h2>
          <p className="under">{search ? "Thử từ khác, gõ không dấu cũng được, hoặc viết góp ý mới." : "Bài đầu tiên có thể là của bạn."}</p>
        </div>
      )}
      {(page > 1 || found.length > 30) && (
        <nav className="pages" aria-label="Trang">
          {page > 1 && (
            <Link className="btn btn-quiet" href={to({ trang: page > 2 ? String(page - 1) : undefined })}>
              Trang trước
            </Link>
          )}
          {found.length > 30 && (
            <Link className="btn btn-quiet" href={to({ trang: String(page + 1) })}>
              Trang sau
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
