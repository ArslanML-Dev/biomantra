// The living picture at the top: a village under the sky of this hour, in the air of this hour. The farmer's face shows how the air is.
import Sun from "../components/Sun";
import { thickness } from "../haze";
import { BigTree, Head } from "./pictures";

// Drawn far wider than the frame, so a laptop shows more field instead of a bigger farmer.
const FURROWS = Array.from({ length: 65 }, (_, i) => i - 32).map((i) => `M${200 + i * 50} 234L${200 + i * 29} 164`).join("");

export default function Scene({ pm, tier, height }: { pm: number | null; tier: number; height: number }) {
  const haze = thickness(pm ?? 40);
  return (
    <div className="scene">
      <div className="scenesun" style={{ ["--height" as string]: height }}><Sun pm={pm ?? 40} number={pm === null ? undefined : pm.toFixed(0)} /></div>
      <svg viewBox="0 0 400 250" preserveAspectRatio="xMidYMax slice" stroke="#10251c" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <g className="birds" fill="none"><path d="M60 52q8-8 14 0 6-8 14 0M100 36q6-6 11 0 5-6 11 0" /></g>
        <path d="M-1400 156H-10Q60 112 140 142T290 128 410 150H1800V260H-1400z" fill="#1f8f63" />
        <g transform="translate(322 154)"><path d="M-30-26h60V6h-60z" fill="#fff3d6" /><path d="M-42-24L0-54 42-24z" fill="#e2452b" /><path d="M-8 6v-20H8V6" fill="#8a5230" /></g>
        <g className="sway"><BigTree x={62} y={172} s={1.25} /></g>
        <rect x="-1400" y="60" width="3200" height="120" fill="#c98a55" stroke="none" opacity={haze * 0.62} />
        <path d="M-1400 170H-10Q200 150 410 170H1800V260H-1400z" fill="#ffc02e" />
        <path d={FURROWS} fill="none" stroke="#d98f12" strokeWidth={5} />
        <g transform="translate(204 160) scale(1.5)">
          <path d="M-26 64C-28 32-18 20 0 20S28 32 26 64z" fill="#fff" /><path d="M-8 20L0 32 9 20M0 32v30" fill="none" />
          <path d="M-20 24C-6 36 8 36 20 24L26 34C8 48-8 46-26 34z" fill="#3f9be0" />
          <g className="nod"><Head mood={tier <= 1 ? 1 : tier === 2 ? 0 : -1} mask={tier >= 3} /></g>
        </g>
        <rect x="-1400" y="-10" width="3200" height="280" fill="#c98a55" stroke="none" opacity={haze * 0.24} />
      </svg>
    </div>
  );
}
