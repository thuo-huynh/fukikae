import type { Author } from "../../lib/board";
import { ago, NAMELESS, STATUS, type Status } from "../../lib/words";

export const StatusBadge = ({ status }: { status: Status }) => status !== "new" && <span className={`status is-${status}`}>{STATUS[status]}</span>;

export const When = ({ at }: { at: string }) => (
  <time dateTime={at} suppressHydrationWarning>
    {ago(at)}
  </time>
);

export const By = ({ author }: { author: Author | null }) =>
  author ? (
    <span className="by">
      {author.name ?? NAMELESS} {author.is_owner && <span className="maker">Người làm Torii</span>}
    </span>
  ) : (
    <span className="by muted">Người viết đã xoá</span>
  );
