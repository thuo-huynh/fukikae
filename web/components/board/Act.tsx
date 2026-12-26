"use client";
import { startTransition as startSending, useActionState, useEffect, useRef, type ReactNode } from "react";
import type { Said } from "../../app/gop-y/actions";
import { introduce, NOT_INTRODUCED } from "../../lib/browser";

interface Props {
  action: (before: Said, form: FormData) => Promise<Said>;
  children: ReactNode;
  className?: string;
  /** Run after it went well, for example to close the form. */
  onDone?: () => void;
  /** Keeps what was typed when it went well (settings); without it the form empties. */
  keep?: string;
  /** For signing in: this browser needs no identity of its own first. */
  account?: boolean;
}

/** A form that sends itself to the server, says what went wrong, and does not lose what was typed. */
export function Act({ action, children, className, onDone, keep, account }: Props) {
  const [said, send, busy] = useActionState(async (before: Said, form: FormData): Promise<Said> => (account || (await introduce()) ? action(before, form) : { error: NOT_INTRODUCED }), {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!said.done) return;
    if (!keep) form.current?.reset();
    onDone?.();
    // Only a new answer counts, not a new callback.
  }, [said]);
  return (
    <form
      ref={form}
      className={className}
      // Not `action={send}`: React would empty the form even when the answer is an error.
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        startSending(() => send(data));
      }}
    >
      <fieldset disabled={busy}>{children}</fieldset>
      <p className={said.error ? "form-error" : "form-note"} role="status">
        {said.error ?? (said.done && keep) ?? ""}
      </p>
    </form>
  );
}
