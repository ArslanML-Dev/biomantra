// PM2.5 chart: the last 48 hours (measured/modelled by Open-Meteo) and tomorrow's forecast mean,
// over the CPCB colour bands. Hover or drag a finger to read any hour.
import { useMemo, useState, type PointerEvent } from "react";
import { localeOf } from "../tongue";
import type { Lang } from "../api";

type Point = { t: string; pm25: number };
type Props = { history: Point[]; tomorrow: number; lang: Lang };

const wide = window.innerWidth >= 760;
const W = wide ? 900 : 340, H = wide ? 240 : 170, PAD_L = 34, PAD_R = 78, PAD_T = 10, PAD_B = 24;
const CPCB: [number, string][] = [[30, "#00B050"], [60, "#92D050"], [90, "#FFFF00"], [120, "#FF9900"], [250, "#FF0000"], [9999, "#C00000"]];

/** "Tue 6 PM" in India time. */
const hourLabel = (iso: string, lang: Lang) =>
  new Date(iso).toLocaleString(localeOf(lang), { weekday: "short", hour: "numeric", timeZone: "Asia/Kolkata" });

export default function PmChart({ history, tomorrow, lang }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const { path, area, xs, y, top } = useMemo(() => {
    const top = Math.max(60, ...history.map((p) => p.pm25), tomorrow) * 1.12;
    const y = (v: number) => PAD_T + (1 - v / top) * (H - PAD_T - PAD_B);
    const span = W - PAD_L - PAD_R;
    const xs = history.map((_, i) => PAD_L + (history.length > 1 ? (i / (history.length - 1)) * span : span));
    const path = history.map((p, i) => `${i ? "L" : "M"}${xs[i].toFixed(1)},${y(p.pm25).toFixed(1)}`).join("");
    const area = `${path}L${xs[xs.length - 1]},${H - PAD_B}L${PAD_L},${H - PAD_B}Z`;
    return { path, area, xs, y, top };
  }, [history, tomorrow]);

  if (history.length < 2) return null;

  /** Pick the hour nearest to the pointer. */
  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * W;
    let best = 0;
    xs.forEach((v, i) => { if (Math.abs(v - x) < Math.abs(xs[best] - x)) best = i; });
    setHover(best);
  };

  const lastX = xs[xs.length - 1];
  const fx = W - PAD_R / 2;
  const shown = hover === null ? null : history[hover];
  let lo = 0;
  return (
    <figure className="chart">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}
        aria-label={`PM2.5 over the last ${history.length} hours, ending at ${history[history.length - 1].pm25} µg/m³; tomorrow's forecast ${tomorrow.toFixed(0)} µg/m³`}>
        {CPCB.map(([hi, c]) => {
          const band = lo < top && <rect key={hi} x={PAD_L} width={W - PAD_L - PAD_R / 2 + 10} y={y(Math.min(hi, top))}
            height={Math.max(0, y(lo) - y(Math.min(hi, top)))} fill={c} opacity={0.12} />;
          lo = hi;
          return band;
        })}
        {[0, 60, 120, 250].filter((v) => v < top).map((v) => (
          <g key={v}>
            <line x1={PAD_L} x2={W - 4} y1={y(v)} y2={y(v)} className="grid" />
            <text x={PAD_L - 5} y={y(v) + 3} className="axis" textAnchor="end">{v}</text>
          </g>
        ))}
        <path d={area} className="area" />
        <path d={path} className="line" pathLength={1} />
        <line x1={lastX} x2={fx} y1={y(history[history.length - 1].pm25)} y2={y(tomorrow)} className="dash" />
        <circle cx={fx} cy={y(tomorrow)} r={6} className="next" />
        <text x={fx} y={H - 6} className="axis strong" textAnchor="middle">{lang === "hi" ? "कल" : "Next day"}</text>
        <text x={PAD_L} y={H - 6} className="axis">{hourLabel(history[0].t, lang)}</text>
        <text x={lastX} y={H - 6} className="axis" textAnchor="end">{lang === "hi" ? "अभी" : "Now"}</text>
        {shown && hover !== null && (
          <g>
            <line x1={xs[hover]} x2={xs[hover]} y1={PAD_T} y2={H - PAD_B} className="cursor" />
            <circle cx={xs[hover]} cy={y(shown.pm25)} r={4} className="dot" />
          </g>
        )}
      </svg>
      <figcaption className="note">
        {shown ? <><b>{shown.pm25.toFixed(0)} µg/m³</b>, {hourLabel(shown.t, lang)}</>
          : (lang === "hi" ? "किसी भी घंटे को देखने के लिए चार्ट पर उँगली रखें" : "Touch or hover the chart to read any hour")}
      </figcaption>
    </figure>
  );
}
