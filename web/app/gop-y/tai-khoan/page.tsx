import type { Metadata } from "next";
import Link from "next/link";
import { DeleteAccount, NameForm, Unblock } from "../../../components/board/AccountForms";
import { SignIn } from "../../../components/board/SignIn";
import { call, me } from "../../../lib/board";
import { safeNext } from "../../../lib/words";
import { signOut } from "../actions";

export const metadata: Metadata = { title: "Tài khoản", robots: { index: false } };

export default async function Account({ searchParams }: { searchParams: Promise<{ next?: string; loi?: string }> }) {
  const { next, loi } = await searchParams;
  const who = await me();
  if (!who)
    return (
      <div className="narrow">
        <h1>Đăng nhập để góp ý</h1>
        {loi && (
          <p className="form-error" role="alert">
            Đăng nhập chưa xong. Bạn thử lại nhé.
          </p>
        )}
        <p className="under">
          Đọc thì không cần đăng nhập. Bình chọn, viết bài và bình luận thì cần. Xem <Link href="/rieng-tu">Torii giữ lại những gì</Link>.
        </p>
        <SignIn next={safeNext(next)} className="btn btn-primary lg">
          Đăng nhập bằng Google
        </SignIn>
      </div>
    );
  const blocked = who.is_owner ? await call<{ id: string; name: string }[]>("blocked_members") : [];
  return (
    <div className="narrow">
      <h1>{who.name ? "Tài khoản" : "Chọn tên hiển thị"}</h1>
      {who.blocked ? <p className="under">Tài khoản của bạn đã bị chặn đăng bài.</p> : <NameForm name={who.name} next={who.name ? null : safeNext(next)} />}
      {blocked.length > 0 && (
        <section>
          <h2>Đang bị chặn</h2>
          <ul className="blocked">
            {blocked.map((m) => (
              <li key={m.id}>
                {m.name} <Unblock member={m.id} />
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="row leave">
        <form action={signOut}>
          <button className="btn btn-quiet">Đăng xuất</button>
        </form>
        <DeleteAccount />
      </section>
    </div>
  );
}
