"use client";
import { blockMember, signIn } from "../../app/gop-y/actions";
import { Act } from "./Act";

export function SignIn() {
  return (
    <Act action={signIn} className="write" keep=" " account>
      <label className="field-row">
        Email
        <input className="field short" type="email" name="email" required autoComplete="username" />
      </label>
      <label className="field-row">
        Mật khẩu
        <input className="field short" type="password" name="password" required autoComplete="current-password" />
      </label>
      <button className="btn btn-primary">Đăng nhập</button>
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
