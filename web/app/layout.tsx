import type { Metadata, Viewport } from "next";
import { BIZ_UDPGothic, Bricolage_Grotesque, JetBrains_Mono } from "next/font/google";
import type { ReactNode } from "react";
import icon from "../../docs/brand/icon.svg";
import share from "../../docs/images/hero.jpg";
import { Frame } from "../components/Frame";
import { DEFAULT, lookOf } from "../lib/look";
import "./site.css";

const ui = Bricolage_Grotesque({ subsets: ["latin", "vietnamese"], variable: "--ui" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--mono", preload: false });
const jp = BIZ_UDPGothic({ weight: ["400", "700"], variable: "--jp", preload: false });

const title = "Torii: học tiếng Nhật từ video và bài đọc bạn thích";
const description = "App Windows miễn phí: furigana, màu ngữ pháp, tra từ có âm Hán Việt, bản dịch tiếng Việt, shadowing và ôn thẻ, từ link YouTube, video trên máy, PDF hoặc văn bản.";
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;

export const metadata: Metadata = {
  metadataBase: new URL(host ? `https://${host}` : "http://localhost:3000"),
  title: { default: title, template: "%s · Torii" },
  description,
  icons: icon.src,
  openGraph: { title, description, locale: "vi_VN", type: "website", siteName: "Torii", images: [{ url: share.src, width: share.width, height: share.height }] },
  twitter: { card: "summary_large_image" },
};
export const viewport: Viewport = { themeColor: DEFAULT.bg };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="vi" className={`${ui.variable} ${mono.variable} ${jp.variable}`} style={lookOf(DEFAULT)}>
      <body>
        <Frame>{children}</Frame>
      </body>
    </html>
  );
}
