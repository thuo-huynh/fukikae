// The YouTube IFrame player (ADR 0006): YouTube plays inside its own frame; the app only
// reads the time and seeks. Nothing is downloaded.
import { useEffect, useRef } from "react";
import type { MediaCtl } from "../playback";

export function videoCtl(v: HTMLVideoElement): MediaCtl {
  return {
    time: () => v.currentTime * 1000,
    paused: () => v.paused,
    play: () => void v.play().catch(() => {}),
    pause: () => v.pause(),
    seek: (ms) => {
      v.currentTime = Math.max(0, ms) / 1000;
    },
    rate: (r) => {
      v.playbackRate = r;
    },
    fullscreen: () => void v.requestFullscreen().catch(() => {}),
  };
}

interface YTPlayer {
  getCurrentTime(): number;
  getPlayerState(): number;
  playVideo(): void;
  pauseVideo(): void;
  seekTo(s: number, allowSeekAhead: boolean): void;
  setPlaybackRate(r: number): void;
  getIframe(): HTMLIFrameElement;
  destroy(): void;
}
type YTNamespace = { Player: new (el: HTMLElement, opts: unknown) => YTPlayer };
declare global {
  interface Window {
    YT?: YTNamespace;
    onYouTubeIframeAPIReady?: () => void;
  }
}

let apiLoad: Promise<YTNamespace> | null = null;
function loadApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  apiLoad ??= new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://www.youtube.com/iframe_api";
    s.onerror = () => {
      apiLoad = null;
      reject(new Error("offline"));
    };
    window.onYouTubeIframeAPIReady = () => resolve(window.YT!);
    document.head.appendChild(s);
  });
  return apiLoad;
}

/** Vietnamese for the player's error codes. */
export function ytErrorText(code: number | "offline"): string {
  if (code === "offline") return "Không tải được YouTube. Có thể máy đang mất mạng. Câu, tra từ và lưu từ vẫn dùng được.";
  if (code === 101 || code === 150) return "Chủ video không cho phát video này bên ngoài YouTube. Câu, tra từ và lưu từ vẫn dùng được.";
  if (code === 153) return "YouTube từ chối trình phát nhúng trong app (lỗi 153). Câu, tra từ và lưu từ vẫn dùng được.";
  if (code === 100) return "Video không còn trên YouTube hoặc đã chuyển sang riêng tư.";
  return `YouTube báo lỗi ${code} khi phát video này.`;
}

export function YouTubeFrame(props: {
  videoId: string;
  onReady: (ctl: MediaCtl) => void;
  onPlaying: (playing: boolean) => void;
  onError: (code: number | "offline") => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const cb = useRef(props);
  cb.current = props;

  useEffect(() => {
    let player: YTPlayer | null = null;
    let dead = false;
    const mount = document.createElement("div");
    host.current?.appendChild(mount);
    loadApi().then(
      (YT) => {
        if (dead) return;
        player = new YT.Player(mount, {
          videoId: props.videoId,
          width: "100%",
          height: "100%",
          playerVars: { playsinline: 1, rel: 0, cc_load_policy: 0, iv_load_policy: 3, origin: location.origin },
          events: {
            onReady: () => {
              const p = player!;
              // After a seek the player keeps answering the old time for a moment.
              let sought: { from: number; to: number; until: number } | null = null;
              cb.current.onReady({
                time: () => {
                  const at = p.getCurrentTime() * 1000;
                  if (sought && performance.now() < sought.until && Math.abs(at - sought.from) < 600) return sought.to;
                  sought = null;
                  return at;
                },
                paused: () => p.getPlayerState() !== 1,
                play: () => p.playVideo(),
                pause: () => p.pauseVideo(),
                seek: (ms) => {
                  const from = p.getCurrentTime() * 1000;
                  if (Math.abs(from - ms) > 600) sought = { from, to: ms, until: performance.now() + 1500 };
                  p.seekTo(Math.max(0, ms) / 1000, true);
                },
                rate: (r) => p.setPlaybackRate(r),
                fullscreen: () => void p.getIframe().requestFullscreen().catch(() => {}),
              });
            },
            onStateChange: (e: { data: number }) => cb.current.onPlaying(e.data === 1),
            onError: (e: { data: number }) => cb.current.onError(e.data),
          },
        });
      },
      () => !dead && cb.current.onError("offline"),
    );
    return () => {
      dead = true;
      player?.destroy();
      mount.remove();
    };
  }, [props.videoId]);

  return <div className="yt-frame" ref={host} />;
}
