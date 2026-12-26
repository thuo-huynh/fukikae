import type { Metadata } from "next";
import board from "../images/gop-y.jpg";

/** The address people know. The first one, torii-app-lovat.vercel.app, still answers, so pages name this one as theirs. */
export const SITE = "https://torii-jp.vercel.app";

/**
 * What other sites show for a link to a page of the board. Without its own, a page is shown with the
 * landing page's title and picture, and people who press it are surprised to land on the board.
 */
export const boardPreview = (title: string, description: string, path: string): Metadata["openGraph"] => ({
  title,
  description,
  url: path,
  locale: "vi_VN",
  type: "website",
  siteName: "Torii",
  images: [{ url: board.src, width: board.width, height: board.height, alt: "Góp ý cho Torii" }],
});
