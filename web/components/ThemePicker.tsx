"use client";
import { useState } from "react";
import { BUILT_IN, DEFAULT, lookOf } from "../lib/look";

/** The app's thirteen themes. Pressing one repaints this very page. */
export function ThemePicker() {
  const [id, setId] = useState(DEFAULT.id);
  const wear = (t: (typeof BUILT_IN)[number]) => {
    for (const [name, value] of Object.entries(lookOf(t))) document.documentElement.style.setProperty(name, value);
    setId(t.id);
  };
  return (
    <div className="themes" role="group" aria-label="Theme">
      {BUILT_IN.map((t) => (
        <button key={t.id} className="theme" aria-pressed={id === t.id} onClick={() => wear(t)}>
          <span className="swatch" style={{ background: `radial-gradient(circle at 100% 0, color-mix(in srgb, ${t.glow1} 55%, transparent), transparent 70%), radial-gradient(circle at 0 100%, color-mix(in srgb, ${t.glow2} 50%, transparent), transparent 60%), ${t.bg}`, color: t.ink }}>
            <span lang="ja">
              新しい<b style={{ color: t.accent }}>発見</b>
            </span>
          </span>
          {t.name}
        </button>
      ))}
    </div>
  );
}
