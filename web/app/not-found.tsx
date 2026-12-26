import Link from "next/link";

export const metadata = { title: "Không có trang này" };

export default function NotFound() {
  return (
    <section className="wrap part">
      <h1>Không có trang này</h1>
      <p className="under">Link có thể đã cũ hoặc gõ nhầm.</p>
      <Link className="btn btn-quiet" href="/">
        Về trang đầu
      </Link>
    </section>
  );
}
