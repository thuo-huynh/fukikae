"use client";
import { useState } from "react";
import { blockMember, deleteAccount, setName } from "../../app/gop-y/actions";
import { Act } from "./Act";

export function NameForm({ name, next }: { name: string | null; next: string | null }) {
  return (
    <Act action={setName} className="write" keep="Đã lưu tên.">
      {next && <input type="hidden" name="next" value={next} />}
      <label className="field-row">
        Tên hiển thị
        <input className="field short" name="name" required minLength={2} maxLength={30} defaultValue={name ?? ""} autoComplete="nickname" />
      </label>
      <div className="row">
        <button className="btn btn-primary">{name ? "Lưu tên" : "Bắt đầu góp ý"}</button>
        <span className="small">Mọi người thấy tên này cạnh bài của bạn. Email của bạn không hiện ở đâu cả.</span>
      </div>
    </Act>
  );
}

export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button className="btn btn-quiet" onClick={() => setOpen(true)}>
        Xoá tài khoản
      </button>
    );
  return (
    <Act action={deleteAccount} className="confirm">
      <p>Tài khoản, email và bình chọn của bạn sẽ bị xoá. Bài và bình luận ở lại nhưng không còn tên bạn. Muốn xoá cả bài thì xoá từng bài trước.</p>
      <label className="check">
        <input type="checkbox" name="sure" /> Tôi hiểu, và không lấy lại được
      </label>
      <div className="row">
        <button className="btn btn-danger">Xoá tài khoản</button>
        <button className="btn btn-quiet" type="button" onClick={() => setOpen(false)}>
          Giữ lại
        </button>
      </div>
    </Act>
  );
}

export function Unblock({ member }: { member: string }) {
  return (
    <Act action={blockMember}>
      <input type="hidden" name="member" value={member} />
      <input type="hidden" name="on" value="0" />
      <button className="btn btn-quiet">Bỏ chặn</button>
    </Act>
  );
}
