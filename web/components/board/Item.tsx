"use client";
import { useState, type ReactNode } from "react";
import { blockMember, deleteComment, deletePost, editComment, editPost, hideComment, hidePost } from "../../app/gop-y/actions";
import type { Author } from "../../lib/board";
import { Act } from "./Act";

interface Props {
  what: "post" | "comment";
  id: number;
  author: Author | null;
  title?: string;
  body: string;
  hidden: boolean;
  mine: boolean;
  owner: boolean;
  children: ReactNode;
}

/** A Post's text or a Comment, with what its author and the Owner can do to it. */
export function Item({ what, id, author, title, body, hidden, mine, owner, children }: Props) {
  const [open, setOpen] = useState<"" | "edit" | "delete" | "block">("");
  const close = () => setOpen("");
  const post = what === "post";
  if (open === "edit")
    return (
      <Act action={post ? editPost : editComment} className="write" onDone={close} keep=" ">
        <input type="hidden" name="id" value={id} />
        {post && (
          <label className="field-row">
            Tiêu đề
            <input className="field" name="title" required minLength={5} maxLength={120} defaultValue={title} />
          </label>
        )}
        <label className="field-row">
          {post ? "Nội dung" : "Bình luận"}
          <textarea className="field" name="body" rows={post ? 8 : 4} maxLength={post ? 5000 : 3000} required={!post} defaultValue={body} />
        </label>
        <div className="row">
          <button className="btn btn-primary">Lưu</button>
          <button className="btn btn-quiet" type="button" onClick={close}>
            Thôi
          </button>
        </div>
      </Act>
    );
  return (
    <>
      {hidden && <p className="note">{owner ? "Đang ẩn với mọi người, trừ bạn và người viết." : "Người làm Torii đã ẩn nội dung này. Chỉ bạn còn thấy nó."}</p>}
      {children}
      {(mine || owner) && (
        <div className="tools">
          {mine && (
            <>
              <button onClick={() => setOpen("edit")}>Sửa</button>
              <button onClick={() => setOpen("delete")}>Xoá</button>
            </>
          )}
          {owner && !mine && (
            <>
              <Act action={post ? hidePost : hideComment}>
                <input type="hidden" name="id" value={id} />
                <input type="hidden" name="on" value={hidden ? "0" : "1"} />
                <button>{hidden ? "Hiện lại" : "Ẩn"}</button>
              </Act>
              {author && <button onClick={() => setOpen("block")}>Chặn người này</button>}
            </>
          )}
        </div>
      )}
      {open === "delete" && (
        <Act action={post ? deletePost : deleteComment} className="confirm">
          <input type="hidden" name="id" value={id} />
          <p>{post ? "Xoá bài này? Không lấy lại được. Bình luận của người khác sẽ ở lại." : "Xoá bình luận này? Không lấy lại được."}</p>
          <div className="row">
            <button className="btn btn-danger">Xoá</button>
            <button className="btn btn-quiet" type="button" onClick={close}>
              Giữ lại
            </button>
          </div>
        </Act>
      )}
      {open === "block" && author && (
        <Act action={blockMember} className="confirm" onDone={close}>
          <input type="hidden" name="member" value={author.id} />
          <input type="hidden" name="on" value="1" />
          <p>Chặn {author.name ?? "người này"}? Mọi bài và bình luận của họ sẽ bị ẩn, và họ không viết hay bình chọn từ trình duyệt đó được nữa. Bỏ chặn ở trang Quản lý.</p>
          <div className="row">
            <button className="btn btn-danger">Chặn</button>
            <button className="btn btn-quiet" type="button" onClick={close}>
              Thôi
            </button>
          </div>
        </Act>
      )}
    </>
  );
}
