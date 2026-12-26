// A round paper filter, the kind PM2.5 is weighed on. Grains land on it as the dose goes up and blow off as it
// goes down. One grain is half a microgram, until the paper is full.
import { useEffect, useRef } from "react";
import { reducedMotion } from "./hooks";

export const GRAIN_UG = 0.5;
const MOST = 3200;
const FALL_MS = 620;

type Grain = { x: number; y: number; r: number; shade: number; drift: number; from: number };

/** Fixed places for every grain, so the same dose always looks the same. */
const GRAINS: Grain[] = (() => {
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  return Array.from({ length: MOST }, () => {
    const angle = random() * Math.PI * 2, far = Math.sqrt(random()) * 0.93;
    return { x: Math.cos(angle) * far, y: Math.sin(angle) * far, r: 0.9 + random() * random() * 2.4, shade: random(), drift: random() - 0.5, from: random() };
  });
})();
const SHADES = ["#5a3a1c", "#7a5228", "#99703a", "#3b2a1a"];

export default function FilterPaper({ dose, label }: { dose: number; label: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const goal = useRef(0);
  const wake = useRef<() => void>(() => undefined);
  goal.current = Math.min(MOST, Math.round(dose / GRAIN_UG));

  useEffect(() => {
    const el = canvas.current!, ctx = el.getContext("2d");
    if (!ctx) return;
    const place = new Float32Array(MOST); // 0 = in the air, 1 = on the paper
    let frame = 0, last = 0;
    const still = reducedMotion();

    /** One frame: move every grain towards where it belongs, then draw the paper and the grains. */
    const draw = (now: number) => {
      frame = 0;
      const step = still ? 1 : Math.min(50, now - last || 16) / FALL_MS;
      last = now;
      const size = el.clientWidth, density = Math.min(2, window.devicePixelRatio || 1);
      if (el.width !== Math.round(size * density)) { el.width = el.height = Math.round(size * density); }
      const R = size * 0.4, c = size / 2;
      ctx.setTransform(density, 0, 0, density, 0, 0);
      ctx.clearRect(0, 0, size, size);
      ctx.shadowColor = "#10251c40"; ctx.shadowBlur = size * 0.05; ctx.shadowOffsetY = size * 0.015;
      ctx.fillStyle = "#fffef8";
      ctx.beginPath(); ctx.arc(c, c, R, 0, Math.PI * 2); ctx.fill();
      ctx.shadowColor = "transparent";
      ctx.strokeStyle = "#10251c30"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(c, c, R * 0.955, 0, Math.PI * 2); ctx.stroke();
      let busy = false;
      for (let i = 0; i < MOST; i++) {
        const want = i < goal.current ? 1 : 0;
        if (place[i] !== want) {
          const pace = step * (0.55 + GRAINS[i].from); // grains do not all land together
          place[i] = want ? Math.min(1, place[i] + pace) : Math.max(0, place[i] - pace);
          busy = true;
        }
        if (!place[i]) continue;
        const g = GRAINS[i], up = (1 - place[i]) ** 2;
        ctx.globalAlpha = Math.min(1, place[i] * 1.4) * 0.86;
        ctx.fillStyle = SHADES[Math.floor(g.shade * SHADES.length)];
        ctx.beginPath();
        ctx.arc(c + g.x * R * 0.94 + up * g.drift * size * 0.5, c + g.y * R * 0.94 - up * size * (0.25 + g.from * 0.3), g.r * Math.sqrt(size / 380), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (busy) wake.current();
    };
    wake.current = () => { if (!frame) frame = requestAnimationFrame(draw); };
    const sizes = new ResizeObserver(() => wake.current());
    sizes.observe(el);
    return () => { cancelAnimationFrame(frame); wake.current = () => undefined; sizes.disconnect(); };
  }, []);
  useEffect(() => wake.current(), [dose]);

  return <canvas ref={canvas} className="paper" role="img" aria-label={label} />;
}
