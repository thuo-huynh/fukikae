import Link from "next/link";
import type { ReactNode } from "react";
import { COFFEE } from "../lib/coffee";
import { REPOSITORY } from "../lib/release";
import { Coffee } from "./Icons";
import { Logo } from "./Logo";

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
          <Link href="/gop-y">Góp ý</Link>
        </nav>
      </header>
      <main id="main">{children}</main>
      <footer className="foot wrap">
        <p>
          <b>Torii</b> <span lang="ja">鳥居</span> là chiếc cổng ở lối vào đền Nhật.
        </p>
        <a className="btn btn-quiet" href={COFFEE}>
          <Coffee /> Mời tác giả ly cà phê
        </a>
        <nav aria-label="Cuối trang">
          <Link href="/gop-y">Góp ý</Link>
          <a href={`${REPOSITORY}/releases`}>Các bản đã ra</a>
          <a href={REPOSITORY}>Mã nguồn</a>
          <Link href="/rieng-tu">Riêng tư</Link>
          <a href={`${REPOSITORY}/blob/main/LICENSE.md`}>Giấy phép</a>
        </nav>
      </footer>
    </>
  );
}
