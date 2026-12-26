import type { Metadata } from "next";
import Link from "next/link";
import { WritePost } from "../../../components/board/WritePost";
import { me } from "../../../lib/board";
import { boardPreview } from "../../../lib/preview";

export const metadata: Metadata = {
  title: "Viết góp ý",
  robots: { index: false },
  openGraph: boardPreview("Viết góp ý cho Torii", "Bạn muốn app có thêm gì, hoặc chỗ nào chưa chạy đúng? Không cần đăng nhập.", "/gop-y/moi"),
};

/** The app opens this page with its own version in `ban`. */
export default async function NewPost({ searchParams }: { searchParams: Promise<{ ban?: string }> }) {
  const { ban } = await searchParams;
  const who = await me();
  return (
    <div className="narrow">
      <Link className="back" href="/gop-y">
        Tất cả góp ý
      </Link>
      <h1>Viết góp ý</h1>
      {who?.blocked ? <p className="under">Bạn đã bị chặn đăng bài.</p> : <WritePost name={who?.name ?? null} version={/^[\w.+-]{1,20}$/.test(ban ?? "") ? ban! : ""} />}
    </div>
  );
}
