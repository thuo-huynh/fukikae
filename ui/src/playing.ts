// What the Study screen tells the rest of the app: whether its Source is playing right now (the glow
// and the edge light follow it) and the main colour of its picture (the accent may follow it).
import { useSyncExternalStore } from "react";

function shared<T>(first: T): [(now: T) => void, () => T] {
  let value = first;
  const listeners = new Set<() => void>();
  const listen = (f: () => void) => {
    listeners.add(f);
    return () => listeners.delete(f);
  };
  return [
    (now) => {
      if (now === value) return;
      value = now;
      listeners.forEach((f) => f());
    },
    () => useSyncExternalStore(listen, () => value),
  ];
}

export const [setNowPlaying, useNowPlaying] = shared(false);
export const [setVideoColor, useVideoColor] = shared<string | null>(null);
