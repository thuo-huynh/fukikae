"use client";
import { createPost } from "../../app/gop-y/actions";
import { Act } from "./Act";
import { NameField } from "./NameField";

export function WritePost({ name, version }: { name: string | null; version: string }) {
  return (
    <Act action={createPost} className="write" keep=" ">
      <label className="field-row">
        Tiêu đề
        <input className="field" name="title" required minLength={5} maxLength={120} placeholder="Ví dụ: Xuất từ đã lưu sang Anki" autoComplete="off" />
      </label>
      <label className="field-row">
        Nói thêm (không bắt buộc)
        <textarea className="field" name="body" rows={6} maxLength={5000} placeholder="Bạn cần nó để làm gì? Nếu là lỗi, bạn đã làm gì và app đã làm gì?" />
      </label>
      <NameField name={name} />
      {version && <input type="hidden" name="version" value={version} />}
      <div className="row">
        <button className="btn btn-primary">Đăng góp ý</button>
        <span className="small">Ai cũng đọc được bài này{version && `, kèm số phiên bản Torii ${version}`}. Đừng ghi thông tin riêng tư.</span>
      </div>
    </Act>
  );
}
