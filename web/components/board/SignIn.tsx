import type { ReactNode } from "react";
import { signIn } from "../../app/gop-y/actions";

export function SignIn({ next, children, className = "btn btn-quiet" }: { next: string; children: ReactNode; className?: string }) {
  return (
    <form action={signIn}>
      <input type="hidden" name="next" value={next} />
      <button className={className}>{children}</button>
    </form>
  );
}
