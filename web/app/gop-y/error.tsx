"use client";
import { REPOSITORY } from "../../lib/release";

export default function BoardError({ reset }: { reset: () => void }) {
  return (
    <div className="narrow">
      <h1>Trang góp ý đang tạm nghỉ</h1>
      <p className="under">
        Chưa lấy được các bài góp ý. Bạn thử lại sau ít phút, hoặc góp ý trên <a href={`${REPOSITORY}/issues`}>GitHub</a>.
      </p>
      <button className="btn btn-quiet" onClick={reset}>
        Thử lại
      </button>
    </div>
  );
}
