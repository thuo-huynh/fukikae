import type { CSSProperties } from "react";
import { BUILT_IN, resolve, type Theme } from "../../ui/src/themes";

export { BUILT_IN };
export const DEFAULT = BUILT_IN[0];
export const lookOf = (t: Theme) => resolve(t, { glow: "medium" }).vars as CSSProperties & Record<string, string>;
