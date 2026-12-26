"use client";
import { addComment } from "../../app/gop-y/actions";
import { Act } from "./Act";
import { NameField } from "./NameField";

export function AddComment({ post, name }: { post: number; name: string | null }) {
  return (
    <Act action={addComment} className="write">
      <input type="hidden" name="post" value={post} />
      <label className="field-row">
        Bình luận của bạn
        <textarea className="field" name="body" rows={4} maxLength={3000} required />
      </label>
      <NameField name={name} />
      <button className="btn btn-primary">Gửi bình luận</button>
    </Act>
  );
}
