import Link from "next/link";
import type { ReactNode } from "react";
import { me } from "../../lib/board";

export default async function BoardLayout({ children }: { children: ReactNode }) {
  // The pages say it when the database cannot be reached; this line alone must not break them.
  const who = await me().catch(() => null);
  return (
    <div className="wrap board-wrap">
      <p className="who">
        <Link href="/gop-y/tai-khoan">{who ? (who.name ?? "Chọn tên hiển thị") : "Đăng nhập"}</Link>
      </p>
      {children}
    </div>
  );
}
