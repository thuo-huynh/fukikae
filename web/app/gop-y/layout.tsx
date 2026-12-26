import Link from "next/link";
import type { ReactNode } from "react";
import { me } from "../../lib/board";

export default async function BoardLayout({ children }: { children: ReactNode }) {
  // Only the Owner sees anything here. The pages say it when the database cannot be reached; this line alone must not break them.
  const who = await me().catch(() => null);
  return (
    <div className="wrap board-wrap">
      {who?.is_owner && (
        <p className="who">
          <Link href="/gop-y/quan-ly">Quản lý</Link>
        </p>
      )}
      {children}
    </div>
  );
}
