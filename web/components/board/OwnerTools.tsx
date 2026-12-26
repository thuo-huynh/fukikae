"use client";
import { setDuplicate, setStatus } from "../../app/gop-y/actions";
import type { Post } from "../../lib/board";
import { statusName, STATUSES } from "../../lib/words";
import { Act } from "./Act";

export function OwnerTools({ post }: { post: Post }) {
  return (
    <section className="owner" aria-label="Dành cho bạn">
      <Act action={setStatus} keep="Đã lưu.">
        <input type="hidden" name="id" value={post.id} />
        <label className="field-row">
          Trạng thái
          <select className="field" name="status" defaultValue={post.status}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {statusName(s, post.kind)}
              </option>
            ))}
          </select>
        </label>
        <label className="field-row">
          Lời nhắn kèm trạng thái
          <textarea className="field" name="note" rows={3} maxLength={1000} defaultValue={post.status_note ?? ""} />
        </label>
        <button className="btn btn-quiet">Lưu trạng thái</button>
      </Act>
      <Act action={setDuplicate} keep="Đã lưu.">
        <input type="hidden" name="id" value={post.id} />
        <label className="field-row">
          Trùng với bài số
          <input className="field short" name="original" inputMode="numeric" pattern="[0-9]*" defaultValue={post.original?.id ?? ""} />
        </label>
        <button className="btn btn-quiet">Lưu bài trùng</button>
      </Act>
    </section>
  );
}
