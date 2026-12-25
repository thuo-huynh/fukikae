// What a screen shows when it has nothing, is still asking, or could not get an answer.
import type { ReactNode } from "react";
import { Icon, type IconName } from "../Icons";

export function Empty({ icon, title, children, action }: { icon: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="state">
      <Icon name={icon} className="ico big" />
      <h2>{title}</h2>
      {children && <p className="muted">{children}</p>}
      {action && <div className="acts">{action}</div>}
    </div>
  );
}

export function Loading({ children }: { children: ReactNode }) {
  return (
    <div className="state" role="status">
      <span className="spinner" aria-hidden="true" />
      <p className="muted">{children}</p>
    </div>
  );
}

/** `next` is what the learner can do about it. */
export function Failed({ error, next }: { error: string; next: ReactNode }) {
  return (
    <div className="state" role="alert">
      <Icon name="warn" className="ico big" />
      <p>{error}</p>
      <div className="acts">{next}</div>
    </div>
  );
}
