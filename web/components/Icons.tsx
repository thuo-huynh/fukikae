import type { ReactNode } from "react";

const icon = (d: ReactNode) => () => (
  <svg className="ico" viewBox="0 0 24 24" aria-hidden="true">
    {d}
  </svg>
);

export const Download = icon(<path d="M12 4v11m-5-5 5 5 5-5M5 20h14" />);
export const Copy = icon(<path d="M9 9h10v11H9zM5 15V4h10" />);
export const Back = icon(<path d="m14 6-6 6 6 6" />);
export const Next = icon(<path d="m10 6 6 6-6 6" />);
export const Plus = icon(<path d="M12 5v14M5 12h14" />);
