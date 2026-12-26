"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createPost, similarPosts, type Similar } from "../../app/gop-y/actions";
import type { Kind } from "../../lib/words";
import { Act } from "./Act";

export function WritePost({ kind: first, version }: { kind: Kind; version: string }) {
  const [kind, setKind] = useState<Kind>(first);
  const [title, setTitle] = useState("");
  const [similar, setSimilar] = useState<Similar[]>([]);
  useEffect(() => {
    let old = false;
    const wait = setTimeout(async () => {
      const found = await similarPosts(title);
      if (!old) setSimilar(found);
    }, 400);
    return () => {
      old = true;
      clearTimeout(wait);
    };
  }, [title]);
  return (
    <Act action={createPost} className="write" keep=" ">
      <div className="seg" role="radiogroup" aria-label="Loại góp ý">
        {(["request", "bug"] as const).map((k) => (
          <label key={k}>
            <input type="radio" name="kind" value={k} checked={kind === k} onChange={() => setKind(k)} />
            <span>{k === "request" ? "Muốn có thêm tính năng" : "Báo lỗi"}</span>
          </label>
        ))}
      </div>
      <label className="field-row">
        Tiêu đề
        <input className="field" name="title" required minLength={5} maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} autoComplete="off" />
      </label>
      {similar.length > 0 && (
        <div className="similar">
          <p>Có bài gần giống. Nếu đúng ý bạn, bình chọn cho bài đó sẽ có ích hơn là viết bài mới.</p>
          <ul>
            {similar.map((s) => (
              <li key={s.id}>
                <Link href={`/gop-y/${s.id}`}>{s.title}</Link> <span className="muted">{s.votes} bình chọn</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <label className="field-row">
        {kind === "bug" ? "Bạn đã làm gì, và app đã làm gì?" : "Bạn cần nó để làm gì?"}
        <textarea className="field" name="body" rows={8} maxLength={5000} required={kind === "bug"} />
      </label>
      {kind === "bug" && (
        <label className="field-row">
          Phiên bản Torii (nếu biết)
          <input className="field short" name="version" maxLength={20} defaultValue={version} placeholder="0.10.0" />
        </label>
      )}
      <div className="row">
        <button className="btn btn-primary">Đăng góp ý</button>
        <span className="small">Ai cũng đọc được bài này. Đừng ghi thông tin riêng tư.</span>
      </div>
    </Act>
  );
}
