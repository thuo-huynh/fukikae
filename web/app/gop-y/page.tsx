import type { Metadata } from "next";
import Link from "next/link";
import { StatusBadge, When } from "../../components/board/Badge";
import { Vote } from "../../components/board/Vote";
import { call, me, type Row } from "../../lib/board";
import { KINDS, statusName, STATUSES, type Kind, type Status } from "../../lib/words";

export const metadata: Metadata = { title: "Góp ý", description: "Đề xuất tính năng, báo lỗi và bình chọn điều Torii nên làm tiếp." };

type Query = Record<"q" | "loai" | "trang-thai" | "xep" | "trang" | "cho-tra-loi" | "ban", string | undefined>;

export default async function Board({ searchParams }: { searchParams: Promise<Query> }) {
  const query = await searchParams;
  const kind = query.loai && query.loai in KINDS ? (query.loai as Kind) : null;
  const status = STATUSES.includes(query["trang-thai"] as Status) ? (query["trang-thai"] as Status) : null;
  const top = query.xep === "nhieu";
  const page = Math.min(1000, Math.max(1, Math.floor(Number(query.trang)) || 1));
  const search = (query.q ?? "").slice(0, 100);
  const who = await me();
  const waiting = !!who?.is_owner && query["cho-tra-loi"] === "1";
  const found = await call<Row[]>("list_posts", { p_search: search, p_kind: kind, p_status: status, p_top: top, p_unanswered: waiting, p_page: page - 1 });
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
          <p className="under">Bạn muốn app có thêm gì, hoặc chỗ nào chưa chạy đúng? Bài nhiều người bình chọn được xem trước.</p>
        </div>
        <Link className="btn btn-primary lg" href={write}>
          Viết góp ý
        </Link>
      </div>

      <div className="filters">
        <nav className="seg" aria-label="Loại">
          <Choice on={!kind} change={{ loai: undefined }}>
            Tất cả
          </Choice>
          <Choice on={kind === "request"} change={{ loai: "request" }}>
            Tính năng
          </Choice>
          <Choice on={kind === "bug"} change={{ loai: "bug" }}>
            Báo lỗi
          </Choice>
        </nav>
        <nav className="seg" aria-label="Sắp xếp">
          <Choice on={!top} change={{ xep: undefined }}>
            Mới nhất
          </Choice>
          <Choice on={top} change={{ xep: "nhieu" }}>
            Nhiều bình chọn
          </Choice>
        </nav>
        <form className="search" action="/gop-y" role="search">
          {(["loai", "trang-thai", "xep", "ban"] as const).map((n) => query[n] && <input key={n} type="hidden" name={n} value={query[n]} />)}
          <input className="field" type="search" name="q" defaultValue={search} placeholder="Tìm góp ý" aria-label="Tìm góp ý" />
        </form>
      </div>
      <nav className="tabs" aria-label="Trạng thái">
        <Choice on={!status && !waiting} change={{ "trang-thai": undefined, "cho-tra-loi": undefined }}>
          Đang mở
        </Choice>
        {STATUSES.map((s) => (
          <Choice key={s} on={status === s} change={{ "trang-thai": s, "cho-tra-loi": undefined }}>
            {statusName(s)}
          </Choice>
        ))}
        {who?.is_owner && (
          <Choice on={waiting} change={{ "cho-tra-loi": "1", "trang-thai": undefined }}>
            Chờ bạn trả lời
          </Choice>
        )}
      </nav>

      {rows.length ? (
        <ul className="posts">
          {rows.map((p) => (
            <li key={p.id}>
              <Vote id={p.id} votes={p.votes} voted={p.voted} member={!!who} />
              <div>
                <h2>
                  <Link href={`/gop-y/${p.id}`}>{p.title}</Link>
                </h2>
                <p className="meta">
                  <StatusBadge status={p.status} kind={p.kind} />
                  <span>{KINDS[p.kind]}</span>
                  <span>
                    {p.author ?? "Tài khoản đã xoá"}, <When at={p.created_at} />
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
          <h2>{search ? `Không tìm thấy “${search}”` : waiting ? "Bạn đã trả lời hết" : status || kind ? "Chưa có bài nào ở đây" : "Chưa có góp ý nào"}</h2>
          <p className="under">{search ? "Thử từ khác, gõ không dấu cũng được, hoặc viết góp ý mới." : waiting ? "Bài mới sẽ hiện ở đây." : "Bài đầu tiên có thể là của bạn."}</p>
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
