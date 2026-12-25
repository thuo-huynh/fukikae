// What the app expects from its window and jsdom does not have. Runs before the app is imported,
// so the app sees the Tauri bridge and takes the same path as on the learner's PC.
import { cleanup } from "@testing-library/react";
import { mockConvertFileSrc, mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { afterEach, beforeEach } from "vitest";
import { media } from "./media";

const bridge = () => {
  mockWindows("main");
  mockConvertFileSrc("windows");
  mockIPC(() => {
    throw "Test chưa mở app bằng openApp";
  });
};
bridge();
media.install();
Element.prototype.scrollIntoView = () => {};
HTMLCanvasElement.prototype.getContext = () => null;
HTMLElement.prototype.requestFullscreen = async () => {};
window.matchMedia = ((query: string) => new FakeMedia(query)) as unknown as typeof matchMedia;

/** Windows' own light or dark choice. Tests change it with `windowsIsDark`. */
class FakeMedia extends EventTarget {
  static all = new Set<FakeMedia>();
  static dark = false;
  static still = false;
  constructor(readonly media: string) {
    super();
    FakeMedia.all.add(this);
  }
  get matches() {
    if (this.media.includes("prefers-color-scheme: dark")) return FakeMedia.dark;
    return this.media.includes("prefers-reduced-motion") && FakeMedia.still;
  }
}
export function windowsIsDark(dark: boolean) {
  FakeMedia.dark = dark;
  for (const m of FakeMedia.all) m.dispatchEvent(new Event("change"));
}
/** Windows' "less motion" choice. */
export function windowsWantsLessMotion(still: boolean) {
  FakeMedia.still = still;
  for (const m of FakeMedia.all) m.dispatchEvent(new Event("change"));
}
/** Minimised, or covered by nothing: what `document.hidden` says. */
export function windowIsHidden(hidden: boolean) {
  Object.defineProperty(document, "hidden", { value: hidden, configurable: true });
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => {
  FakeMedia.all.clear();
  FakeMedia.dark = false;
  FakeMedia.still = false;
  media.reset();
  bridge();
});
afterEach(() => {
  cleanup();
  location.hash = "";
  localStorage.clear();
  document.documentElement.removeAttribute("style");
});
