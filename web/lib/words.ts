// The board's vocabulary in Vietnamese (web/CONTEXT.md). Used on both sides, so nothing here touches the database.

export type Kind = "request" | "bug";
export type Status = "review" | "planned" | "doing" | "done" | "declined";
export const KINDS: Record<Kind, string> = { request: "Tính năng", bug: "Báo lỗi" };
export const STATUSES: Status[] = ["review", "planned", "doing", "done", "declined"];
const STATUS: Record<Status, string> = { review: "Đang xem xét", planned: "Sẽ làm", doing: "Đang làm", done: "Đã có", declined: "Không làm" };
export const statusName = (s: Status, kind?: Kind) => (s === "done" && kind === "bug" ? "Đã sửa" : STATUS[s]);

/** What the database refuses with, in words. */
const REFUSALS: Record<string, string> = {
  signed_out: "Bạn cần đăng nhập trước.",
  no_name: "Bạn cần chọn tên hiển thị trước.",
  blocked: "Tài khoản của bạn đã bị chặn đăng bài.",
  too_many: "Hôm nay bạn đã đăng đủ số lượt. Thử lại vào ngày mai nhé.",
  bad_kind: "Chọn loại góp ý: tính năng hay báo lỗi.",
  bad_title: "Tiêu đề cần từ 5 đến 120 ký tự.",
  bad_body: "Nội dung dài quá 5.000 ký tự.",
  bad_version: "Số phiên bản dài quá 20 ký tự.",
  bad_comment: "Bình luận cần từ 1 đến 3.000 ký tự.",
  bad_name: "Tên cần từ 2 đến 30 ký tự.",
  name_taken: "Tên này là của người làm Torii. Bạn chọn tên khác nhé.",
  not_found: "Không còn bài hoặc bình luận này.",
  not_owner: "Chỉ người làm Torii làm được việc này.",
  needs_reason: "Ghi lý do khi chọn Không làm.",
  bad_note: "Lời nhắn dài quá 1.000 ký tự.",
  bad_status: "Chọn một trạng thái trong danh sách.",
  bad_original: "Không có bài gốc với số này.",
};
export const refusal = (code: string): string | null => REFUSALS[code] ?? null;

/** Where to go after signing in: only pages of the board, never another site. */
export const safeNext = (next: unknown): string => (typeof next === "string" && /^\/gop-y(?![^/?])[\w\-/?=&%.]*$/.test(next) ? next : "/gop-y");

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
