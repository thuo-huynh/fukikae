import type { Metadata } from "next";

export const metadata: Metadata = { title: "Riêng tư" };

export default function Privacy() {
  return (
    <div className="wrap board-wrap">
      <div className="narrow prose">
        <h1>Riêng tư</h1>
        <h2>App Torii</h2>
        <p>Thư viện, từ đã lưu và bản ghi âm nằm trên máy bạn. App không có tài khoản và không gửi chúng đi đâu. App chỉ vào mạng để tải từ điển và mô hình, và khi bạn mở link YouTube.</p>
        <h2>Trang web này</h2>
        <p>Trang không có tài khoản và không có cookie theo dõi. Khi bạn viết góp ý, bình luận hoặc bình chọn, trang giữ lại:</p>
        <ul>
          <li>bài góp ý, bình luận và tên bạn điền, nếu có. Những thứ này là công khai;</li>
          <li>bạn đã bình chọn bài nào. Mọi người chỉ thấy số bình chọn, không thấy ai đã chọn;</li>
          <li>một cookie chứa mã ngẫu nhiên, để nhận ra trình duyệt của bạn khi bạn sửa bài hay bỏ bình chọn. Mã này không gắn với email hay tên thật.</li>
        </ul>
        <p>Dữ liệu này lưu ở Supabase, máy chủ tại Singapore. Trang web chạy trên Vercel, và cả hai nơi có thể ghi lại địa chỉ IP trong nhật ký truy cập.</p>
        <h2>Xoá dữ liệu</h2>
        <p>Bạn sửa hoặc xoá bài và bình luận của mình ngay tại chỗ, trên chính trình duyệt đã viết. Nếu bạn đã xoá cookie hoặc đổi máy, hãy bình luận dưới bài đó để nhờ người làm Torii gỡ giúp.</p>
      </div>
    </div>
  );
}
