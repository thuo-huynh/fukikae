// A stand-in for the <video> and <audio> elements: jsdom has the tags but cannot play.
interface Playing {
  at: number;
  paused: boolean;
  rate: number;
}

const state = new WeakMap<HTMLMediaElement, Playing>();
const of = (el: HTMLMediaElement) => {
  let s = state.get(el);
  if (!s) state.set(el, (s = { at: 0, paused: true, rate: 1 }));
  return s;
};

export const media = {
  /** Every URL that started playing, in order. */
  played: [] as string[],
  reset() {
    media.played = [];
  },
  install() {
    const p = HTMLMediaElement.prototype;
    Object.defineProperties(p, {
      currentTime: { configurable: true, get(this: HTMLMediaElement) { return of(this).at; }, set(this: HTMLMediaElement, v: number) { of(this).at = v; } },
      paused: { configurable: true, get(this: HTMLMediaElement) { return of(this).paused; } },
      playbackRate: { configurable: true, get(this: HTMLMediaElement) { return of(this).rate; }, set(this: HTMLMediaElement, v: number) { of(this).rate = v; } },
    });
    p.play = async function () {
      of(this).paused = false;
      media.played.push(this.src);
      this.dispatchEvent(new Event("play"));
    };
    p.pause = function () {
      if (of(this).paused) return;
      of(this).paused = true;
      this.dispatchEvent(new Event("pause"));
    };
    p.load = () => {};
  },
};

/** The video on the Study screen. */
export const video = () => {
  const v = document.querySelector("video");
  if (!v) throw new Error("Không có video trên màn hình");
  return v;
};
