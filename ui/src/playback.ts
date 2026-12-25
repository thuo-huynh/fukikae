// Moving through the Lines of a Source: which one is on, what plays, and when it stops by itself.
// The clock is kept out of React state so that only the timeline redraws while a video runs.
import { onEvent } from "./api";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { lineAt } from "./lib";
import { setNowPlaying } from "./playing";
import type { Line } from "./types";

/** What the Study screen needs from any player. Times in milliseconds. */
export interface MediaCtl {
  time(): number;
  paused(): boolean;
  play(): void;
  pause(): void;
  seek(ms: number): void;
  rate(r: number): void;
  fullscreen(): void;
}

export interface Clock {
  now: () => number;
  set: (ms: number) => void;
  subscribe: (f: () => void) => () => void;
}

function createClock(): Clock {
  let at = 0;
  const all = new Set<() => void>();
  return {
    now: () => at,
    set: (ms) => {
      if (ms === at) return;
      at = ms;
      all.forEach((f) => f());
    },
    subscribe: (f) => {
      all.add(f);
      return () => void all.delete(f);
    },
  };
}

export interface PlaybackOptions {
  lines: Line[];
  /** Plays each Line this many times; 1 plays straight on. */
  times: number;
  /** Stops at the end of each Line and waits for the learner. */
  stopAfterLine: boolean;
  rate: number;
  /** For a Source without a recording: reads the Line aloud. */
  read: ((text: string) => void) | null;
}

export function usePlayback(o: PlaybackOptions) {
  const { lines, times, stopAfterLine, rate, read } = o;
  const [cur, setCur] = useState(0);
  const [playing, setPlaying] = useState(false);
  /** Which time the current Line is playing, from 1. */
  const [round, setRound] = useState(1);
  const roundNow = useRef(1);
  const ctl = useRef<MediaCtl | null>(null);
  const [clock] = useState(createClock);

  const startRound = useCallback((n: number) => {
    roundNow.current = n;
    setRound(n);
  }, []);
  useEffect(() => startRound(1), [startRound, times]);

  const land = useCallback(
    (ms: number) => {
      ctl.current?.seek(ms);
      clock.set(ms);
    },
    [clock],
  );

  /** Goes to a Line. With `play` it is heard, from its start. */
  const seek = useCallback(
    (i: number, play = false) => {
      const l = lines[i];
      if (!l) return;
      setCur(i);
      startRound(1);
      if (read) {
        if (play) read(l.ja);
        return;
      }
      land(l.startMs);
      if (play) ctl.current?.play();
    },
    [lines, read, land, startRound],
  );

  /** Goes to a moment of the video. */
  const jump = useCallback(
    (ms: number) => {
      land(ms);
      const i = lineAt(lines, ms);
      if (i >= 0) setCur(i);
      startRound(1);
    },
    [lines, land, startRound],
  );

  const toggle = useCallback(() => {
    const v = ctl.current;
    if (!v) return;
    if (!v.paused()) return v.pause();
    const l = lines[cur];
    // The Line was heard to its end and the learner had their turn: on to the next one.
    if (stopAfterLine && l && v.time() >= l.endMs - 50) return seek(cur + 1 < lines.length ? cur + 1 : cur, true);
    v.play();
  }, [lines, cur, stopAfterLine, seek]);

  // Follow the player closely: timeupdate alone fires only every 250 ms.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const v = ctl.current;
      if (!v) return;
      const ms = v.time();
      clock.set(ms);
      const l = lines[cur];
      const i = lineAt(lines, ms);
      const again = l && roundNow.current < times;
      if (stopAfterLine && l && ms >= l.endMs) {
        v.pause();
      } else if (again && ms >= l.endMs) {
        startRound(roundNow.current + 1);
        land(l.startMs);
      } else if (again && i > cur) {
        // The next Line overlaps this one's end: stay until this one finishes.
      } else if (i >= 0 && i !== cur) {
        setCur(i);
        startRound(1);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, lines, cur, times, stopAfterLine, clock, land, startRound]);

  useEffect(() => {
    ctl.current?.rate(rate);
  }, [rate]);

  useEffect(() => {
    setNowPlaying(playing);
    return () => setNowPlaying(false);
  }, [playing]);

  // Closed to the tray: nothing may play where nobody sees it.
  useEffect(() => onEvent("window-hidden", () => ctl.current?.pause()), []);

  const attach = useCallback(
    (c: MediaCtl | null) => {
      ctl.current = c;
      c?.rate(rate);
    },
    [rate],
  );

  return useMemo(() => ({ cur, setCur, playing, setPlaying, round, clock, ctl, attach, seek, jump, toggle }), [cur, playing, round, clock, attach, seek, jump, toggle]);
}
export type Playback = ReturnType<typeof usePlayback>;
