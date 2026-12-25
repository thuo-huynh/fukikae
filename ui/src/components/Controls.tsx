// The controls every screen and the Settings page are built from.
import { useId, type KeyboardEvent, type ReactNode } from "react";

/** One choice out of a few, side by side. Arrow keys move the choice, like native radios. */
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly (readonly [T, ReactNode])[]; onChange: (v: T) => void }) {
  const move = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    e.stopPropagation();
    const at = options.findIndex(([v]) => v === value);
    const next = (at + step + options.length) % options.length;
    onChange(options[next][0]);
    (e.currentTarget.children[next] as HTMLElement).focus();
  };
  const known = options.some(([v]) => v === value);
  return (
    <div className="seg" role="radiogroup" aria-label={label} onKeyDown={move}>
      {options.map(([v, text], i) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} tabIndex={value === v || (!known && i === 0) ? 0 : -1} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return <button className="switch" type="button" role="switch" aria-label={label} aria-checked={on} onClick={() => onChange(!on)} />;
}

export function Range({ label, value, min, max, step, show, onChange }: { label: string; value: number; min: number; max: number; step: number; show: (v: number) => string; onChange: (v: number) => void }) {
  const id = useId();
  return (
    <span className="range">
      <input id={id} type="range" aria-label={label} aria-valuetext={show(value)} min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
      <output className="num" htmlFor={id}>
        {show(value)}
      </output>
    </span>
  );
}

/** A colour and its code. Reports while the learner is still moving in the picker. */
export function Color({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="color">
      <span className="num">{value.toUpperCase()}</span>
      <input type="color" aria-label={label} value={value.toLowerCase()} onChange={(e) => onChange(e.target.value.toUpperCase())} />
    </label>
  );
}

/** The list is drawn in the Theme (base.css). While it is open its options have the keyboard, and no
 *  key goes on to the page: a letter finds an option and Esc closes only the list. */
export function Select({ label, value, options, onChange }: { label: string; value: string; options: readonly (readonly [string, string])[]; onChange: (v: string) => void }) {
  return (
    <select className="select" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={(e) => e.target !== e.currentTarget && e.stopPropagation()}>
      {options.map(([v, text]) => (
        <option key={v} value={v}>
          {text}
        </option>
      ))}
    </select>
  );
}

/** One line of Settings: what it is on the left, its control on the right. */
export function Row({ name, hint, children }: { name: ReactNode; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="row">
      <div className="what">
        <b>{name}</b>
        {hint && <small>{hint}</small>}
      </div>
      {children}
    </div>
  );
}

export function Head({ title, note, end }: { title: ReactNode; note?: ReactNode; end?: ReactNode }) {
  return (
    <div className="head">
      <h2>{title}</h2>
      {note && <span className="muted small">{note}</span>}
      {end && <div className="end">{end}</div>}
    </div>
  );
}
