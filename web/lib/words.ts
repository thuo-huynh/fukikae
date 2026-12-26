// The board's vocabulary in Vietnamese (web/CONTEXT.md). Used on both sides, so nothing here touches the database.

export type Status = "new" | "planned" | "doing" | "done";
export const STATUSES: Status[] = ["new", "planned", "doing", "done"];
export const STATUS: Record<Status, string> = { new: "Mới", planned: "Sẽ làm", doing: "Đang làm", done: "Đã có" };
/** Someone who gave no name. */
export const NAMELESS = "Ẩn danh";

/** What the database refuses with, in words. */
const REFUSALS: Record<string, string> = {
  signed_out: "Trang chưa nhận ra trình duyệt của bạn. Bạn bật cookie, tải lại trang rồi thử lại nhé.",
  blocked: "Bạn đã bị chặn đăng bài.",
  too_many: "Hôm nay bạn đã đăng đủ số lượt. Thử lại vào ngày mai nhé.",
  bad_title: "Tiêu đề cần từ 5 đến 120 ký tự.",
  bad_body: "Nội dung dài quá 5.000 ký tự.",
  bad_version: "Số phiên bản dài quá 20 ký tự.",
  bad_comment: "Bình luận cần từ 1 đến 3.000 ký tự.",
  bad_name: "Tên dài quá 30 ký tự.",
  name_taken: "Tên này là của người làm Torii. Bạn chọn tên khác nhé.",
  not_found: "Không còn bài hoặc bình luận này.",
  not_owner: "Chỉ người làm Torii làm được việc này.",
  bad_status: "Chọn một trạng thái trong danh sách.",
};
export const refusal = (code: string): string | null => REFUSALS[code] ?? null;

const day = new Intl.DateTimeFormat("vi-VN", { day: "numeric", month: "numeric", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" });
export function ago(iso: string, now = Date.now()): string {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "vừa xong";
  if (minutes < 60) return `${minutes} phút trước`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} giờ trước`;
  if (minutes < 7 * 24 * 60) return `${Math.floor(minutes / 60 / 24)} ngày trước`;
  return day.format(new Date(iso));
}

/** Splits text into plain pieces and web addresses, so that addresses can be pressed. */
export function pieces(text: string): { text: string; url: boolean }[] {
  return text
    .split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:!?)\]}])/)
    .map((t, i) => ({ text: t, url: i % 2 === 1 }))
    .filter((p) => p.text);
}
