"use client";
import { useRouter } from "next/navigation";
import { useOptimistic, useState, useTransition } from "react";
import { vote } from "../../app/gop-y/actions";

/** "I want this too". For a Visitor it leads to the page that offers signing in. */
export function Vote({ id, votes, voted, member, still }: { id: number; votes: number; voted: boolean; member: boolean; still?: boolean }) {
  const [shown, show] = useOptimistic({ votes, voted });
  const [, start] = useTransition();
  const [error, setError] = useState("");
  const router = useRouter();
  const press = () => {
    if (!member) return router.push(`/gop-y/tai-khoan?next=/gop-y/${id}`);
    start(async () => {
      const on = !shown.voted;
      show({ voted: on, votes: shown.votes + (on ? 1 : -1) });
      setError((await vote(id, on)).error ?? "");
    });
  };
  const name = shown.voted ? "Bỏ bình chọn" : "Bình chọn";
  return (
    <div className="vote-box">
      <button className="vote" aria-pressed={shown.voted} aria-label={`${name}, hiện có ${shown.votes}`} title={still ? undefined : name} disabled={still} onClick={press}>
        <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 14 6-6 6 6" />
        </svg>
        <span>{shown.votes}</span>
      </button>
      {error && (
        <p className="form-error" role="status">
          {error}
        </p>
      )}
    </div>
  );
}
