// Whether a Source is playing right now. The glow behind the app and the edge light follow it.
import { useSyncExternalStore } from "react";

let playing = false;
const listeners = new Set<() => void>();

export function setNowPlaying(now: boolean) {
  if (now === playing) return;
  playing = now;
  listeners.forEach((f) => f());
}

export const useNowPlaying = () =>
  useSyncExternalStore(
    (f) => {
      listeners.add(f);
      return () => listeners.delete(f);
    },
    () => playing,
  );
