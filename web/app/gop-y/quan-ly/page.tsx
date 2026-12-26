import type { Metadata } from "next";
import { SignIn, Unblock } from "../../../components/board/OwnerForms";
import { call, me } from "../../../lib/board";
import { NAMELESS } from "../../../lib/words";
import { signOut } from "../actions";

export const metadata: Metadata = { title: "Quản lý", robots: { index: false } };

/** Where the Owner signs in. Statuses, hiding and blocking are on the Posts themselves. */
export default async function Manage() {
  if (!(await me())?.is_owner)
    return (
      <div className="narrow">
        <h1>Dành cho người làm Torii</h1>
        <p className="under">Góp ý và bình chọn thì không cần đăng nhập.</p>
        <SignIn />
      </div>
    );
  const blocked = await call<{ id: string; name: string | null }[]>("blocked_members");
  return (
    <div className="narrow">
      <h1>Quản lý</h1>
      <p className="under">Mở một bài để đổi trạng thái, ẩn bài hoặc bình luận, và chặn người viết.</p>
      <section>
        <h2>Đang bị chặn</h2>
        {blocked.length ? (
          <ul className="blocked">
            {blocked.map((m) => (
              <li key={m.id}>
                {m.name ?? NAMELESS} <Unblock member={m.id} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Chưa chặn ai.</p>
        )}
      </section>
      <form action={signOut}>
        <button className="btn btn-quiet">Đăng xuất</button>
      </form>
    </div>
  );
}
