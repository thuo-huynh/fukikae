// The theme's two glows behind the app and the light that runs along the window's edge.
// They move only while a Source plays in a visible window, and only `transform` and `opacity`
// change, so the browser composites them without repainting the page (ticket 7).
import { useEffect, useRef } from "react";
import { useMedia, useWindowVisible } from "../media";
import { useNowPlaying } from "../playing";
import { useSettings } from "../settings";

export function Backdrop() {
  const { settings, colors } = useSettings();
  const still = useMedia("(prefers-reduced-motion: reduce)");
  const playing = useNowPlaying();
  const visible = useWindowVisible();
  const run = playing && visible && !still;
  const lap = Number(settings.glow_lap);

  useEffect(() => {
    const root = document.documentElement.style;
    root.setProperty("--motion", run ? "running" : "paused");
    root.setProperty("--glow-lap", `${lap}s`);
  }, [run, lap]);

  return (
    <>
      {settings.glow !== "off" && (
        <div className={`glow glow-${settings.glow_motion}`} aria-hidden="true">
          {settings.glow_motion === "lava" ? <Lava run={run} lap={lap} colors={colors} /> : [<i key="1" />, <i key="2" />]}
        </div>
      )}
      {settings.edge_light === "on" && !still && (
        <div className={`edge-light${run ? " on" : ""}`} aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
        </div>
      )}
    </>
  );
}

const W = 96;
const H = 60;
/** Drops as [glow, radius, phase]: each wanders on its own slow loop. */
const DROPS = [
  [0, 13, 0], [0, 10, 2.1], [0, 8, 4.4],
  [1, 12, 1.2], [1, 10, 3.3], [1, 7, 5.5],
] as const;

const parse = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Drops that melt into each other, painted small and stretched over the window. */
function Lava({ run, lap, colors }: { run: boolean; lap: number; colors: Record<string, string> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  /** Where the loop stopped, 0 to 1, so it goes on from there. */
  const at = useRef(0);
  const [c1, c2, a1, a2] = [colors["--glow-1"], colors["--glow-2"], parseFloat(colors["--glow-1-a"]) / 100, parseFloat(colors["--glow-2-a"]) / 100];

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const [one, two] = [parse(c1), parse(c2)];
    const image = ctx.createImageData(W, H);
    const cover = (field: number, most: number) => {
      const t = Math.min(1, Math.max(0, (field - 0.55) / 0.75));
      return t * t * (3 - 2 * t) * most;
    };
    const paint = () => {
      const turn = at.current * 2 * Math.PI;
      const drops = DROPS.map(([glow, r, phase]) => ({
        glow,
        r2: r * r,
        x: W * (0.5 + 0.46 * Math.sin(turn + phase * 1.7)),
        y: H * (0.5 + 0.5 * Math.cos(turn * (glow ? 1 : 2) + phase)),
      }));
      for (let y = 0, p = 0; y < H; y++)
        for (let x = 0; x < W; x++, p += 4) {
          const f = [0, 0];
          for (const d of drops) f[d.glow] += d.r2 / ((x - d.x) ** 2 + (y - d.y) ** 2 + 1);
          const [below, above] = [cover(f[0], a1), cover(f[1], a2)];
          const alpha = above + below * (1 - above);
          for (let k = 0; k < 3; k++) image.data[p + k] = alpha ? (two[k] * above + one[k] * below * (1 - above)) / alpha : 0;
          image.data[p + 3] = alpha * 255;
        }
      ctx.putImageData(image, 0, 0);
    };
    paint();
    if (!run) return;
    // 15 frames a second is smooth for something this slow and this soft.
    const timer = window.setInterval(() => {
      at.current = (at.current + 1 / (15 * lap)) % 1;
      paint();
    }, 1000 / 15);
    return () => window.clearInterval(timer);
  }, [run, lap, c1, c2, a1, a2]);

  return <canvas ref={canvas} width={W} height={H} />;
}
