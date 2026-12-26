import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Riêng tư" };

export default function Privacy() {
  return (
    <div className="wrap board-wrap">
      <div className="narrow prose">
        <h1>Riêng tư</h1>
        <h2>App Torii</h2>
        <p>Thư viện, từ đã lưu và bản ghi âm nằm trên máy bạn. App không có tài khoản và không gửi chúng đi đâu. App chỉ vào mạng để tải từ điển và mô hình, và khi bạn mở link YouTube.</p>
        <h2>Trang web này</h2>
        <p>Đọc trang không cần đăng nhập và không có cookie theo dõi. Khi bạn đăng nhập bằng Google để góp ý, trang giữ lại:</p>
        <ul>
          <li>email và mã tài khoản Google, chỉ dùng để nhận ra bạn khi đăng nhập, không hiện cho ai và không dùng để gửi thư;</li>
          <li>tên hiển thị do bạn tự chọn;</li>
          <li>bài góp ý, bình luận và bình chọn của bạn. Bài, bình luận và số bình chọn là công khai, còn ai đã bình chọn thì không;</li>
          <li>cookie để giữ bạn đăng nhập.</li>
        </ul>
        <p>Dữ liệu này lưu ở Supabase, máy chủ tại Singapore. Trang web chạy trên Vercel, nơi có thể ghi lại địa chỉ IP trong nhật ký truy cập.</p>
        <h2>Xoá dữ liệu</h2>
        <p>
          Bạn sửa hoặc xoá bài của mình ngay tại bài đó, và xoá cả tài khoản ở trang <Link href="/gop-y/tai-khoan">Tài khoản</Link>. Khi đó email và bình chọn bị xoá, bài còn lại không còn tên bạn.
        </p>
      </div>
    </div>
  );
}
