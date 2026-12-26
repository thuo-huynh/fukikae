import Link from "next/link";
import type { ReactNode } from "react";
import { REPOSITORY } from "../lib/release";
import { Logo } from "./Logo";

export const FEEDBACK = `${REPOSITORY}/issues`;

/** What every page has around it. */
export function Frame({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="glow" aria-hidden="true">
        <i />
        <i />
      </div>
      <a className="skip" href="#main">
        Tới nội dung chính
      </a>
      <header className="top wrap">
        <Link className="brand" href="/">
          <Logo /> Torii
        </Link>
        <nav aria-label="Chính">
          <Link href="/#hoc">Cách học</Link>
          <Link href="/#cai-dat">Cài đặt</Link>
          <a href={FEEDBACK}>Góp ý</a>
        </nav>
      </header>
      <main id="main">{children}</main>
      <footer className="foot wrap">
        <p>
          <b>Torii</b> <span lang="ja">鳥居</span> là chiếc cổng ở lối vào đền Nhật.
        </p>
        <nav aria-label="Cuối trang">
          <a href={FEEDBACK}>Góp ý</a>
          <a href={`${REPOSITORY}/releases`}>Các bản đã ra</a>
          <a href={REPOSITORY}>Mã nguồn</a>
          <a href={`${REPOSITORY}/blob/main/LICENSE.md`}>Giấy phép</a>
        </nav>
      </footer>
    </>
  );
}
