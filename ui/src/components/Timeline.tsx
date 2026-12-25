import { useSyncExternalStore, type KeyboardEvent, type PointerEvent } from "react";
import { fmtTime } from "../lib";
import type { Clock } from "../playback";
import { useSettings } from "../settings";

/** The played part of a timeline in the learner's style: a moving wave, a still one, or a line. */
export function Played({ share }: { share: number }) {
  const { settings } = useSettings();
  const at = `${Math.min(1, Math.max(0, share)) * 100}%`;
  return (
    <span className={`tl tl-${settings.timeline}`} aria-hidden="true">
      <span className="tl-played" style={{ width: at }}>
        <i />
      </span>
      <span className="tl-rest" style={{ left: at }} />
      <span className="tl-knob" style={{ left: at }} />
    </span>
  );
}

/** Where the video is. Click, drag or use the arrow keys to move. */
export function Timeline({ clock, duration, flags = [], onJump }: { clock: Clock; duration: number; flags?: { at: number; word: string }[]; onJump: (ms: number) => void }) {
  const now = useSyncExternalStore(clock.subscribe, clock.now);
  const jump = (ms: number) => onJump(Math.min(duration, Math.max(0, ms)));
  const point = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    jump(((e.clientX - box.left) / box.width) * duration);
  };
  const key = (e: KeyboardEvent) => {
    const to = { ArrowLeft: now - 5000, ArrowDown: now - 5000, ArrowRight: now + 5000, ArrowUp: now + 5000, Home: 0, End: duration }[e.key];
    if (to === undefined || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    e.stopPropagation();
    jump(to);
  };
  return (
    <div className="timeline">
      <span className="num">{fmtTime(now)}</span>
      <div
        className="tl-hit"
        role="slider"
        tabIndex={0}
        aria-label="Thời điểm trong video"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration / 1000)}
        aria-valuenow={Math.round(now / 1000)}
        aria-valuetext={fmtTime(now)}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          point(e);
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // The button is already up: a click, not a drag.
          }
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) point(e);
        }}
        onKeyDown={key}
      >
        <Played share={now / duration} />
        {flags.map((f, i) => (
          <span key={i} className="tl-flag" lang="ja" title={f.word} style={{ left: `${(f.at / duration) * 100}%` }} />
        ))}
      </div>
      <span className="num">{fmtTime(duration)}</span>
    </div>
  );
}
