import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignIn } from "../../../components/board/SignIn";
import { WritePost } from "../../../components/board/WritePost";
import { me } from "../../../lib/board";

export const metadata: Metadata = { title: "Viết góp ý", robots: { index: false } };

export default async function NewPost({ searchParams }: { searchParams: Promise<{ loai?: string; ban?: string }> }) {
  const { loai, ban } = await searchParams;
  const version = /^[\w.+-]{1,20}$/.test(ban ?? "") ? ban! : "";
  const here = `/gop-y/moi${version ? `?ban=${encodeURIComponent(version)}` : ""}`;
  const who = await me();
  if (who && !who.name) redirect(`/gop-y/tai-khoan?next=${encodeURIComponent(here)}`);
  return (
    <div className="narrow">
      <h1>Viết góp ý</h1>
      {!who ? (
        <>
          <p className="under">Đăng nhập để bạn sửa được bài của mình và mỗi người chỉ bình chọn một lần. Email của bạn không hiện ở đâu cả.</p>
          <SignIn next={here} className="btn btn-primary lg">
            Đăng nhập bằng Google
          </SignIn>
        </>
      ) : who.blocked ? (
        <p className="under">Tài khoản của bạn đã bị chặn đăng bài.</p>
      ) : (
        <WritePost kind={loai === "bug" ? "bug" : "request"} version={version} />
      )}
    </div>
  );
}
