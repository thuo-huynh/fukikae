"use client";
import { setStatus } from "../../app/gop-y/actions";
import type { Post } from "../../lib/board";
import { STATUS, STATUSES } from "../../lib/words";
import { Act } from "./Act";

export function OwnerTools({ post }: { post: Post }) {
  return (
    <section className="owner" aria-label="Dành cho bạn">
      <Act action={setStatus} keep="Đã lưu.">
        <input type="hidden" name="id" value={post.id} />
        <label className="field-row">
          Trạng thái
          <select className="field short" name="status" defaultValue={post.status}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS[s]}
              </option>
            ))}
          </select>
        </label>
        <button className="btn btn-quiet">Lưu trạng thái</button>
      </Act>
    </section>
  );
}
