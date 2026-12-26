import type { Author } from "../../lib/board";
import { ago, statusName, type Kind, type Status } from "../../lib/words";

export const StatusBadge = ({ status, kind }: { status: Status; kind: Kind }) => <span className={`status is-${status}`}>{statusName(status, kind)}</span>;

export const When = ({ at }: { at: string }) => (
  <time dateTime={at} suppressHydrationWarning>
    {ago(at)}
  </time>
);

export const By = ({ author }: { author: Author | null }) =>
  author ? (
    <span className="by">
      {author.name} {author.is_owner && <span className="maker">Người làm Torii</span>}
    </span>
  ) : (
    <span className="by muted">Tài khoản đã xoá</span>
  );
