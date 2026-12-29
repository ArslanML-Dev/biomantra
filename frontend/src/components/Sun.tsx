// The sun in the sky of each page, with haze across it. The thicker the air, the wider the haze.
import { thickness } from "../haze";

const LINES = 4;

/** The haze lines as one path of gaps, from the middle of the disc down. */
function haze(pm: number): string {
  const share = 0.24 + 0.46 * thickness(pm); // how much of each step is haze
  const step = 44 / LINES;
  return Array.from({ length: LINES }, (_, k) => `M0 ${(58 + k * step).toFixed(1)}h100v${(step * share * (0.7 + k * 0.2)).toFixed(1)}H0z`).join("");
}

export default function Sun({ pm, number, label }: { pm: number; number?: string; label?: string }) {
  const id = number ? "haze-big" : "haze-small";
  return (
    <svg className="sun" viewBox="0 0 100 100" aria-hidden="true">
      <mask id={id}><path d="M0 0h100v100H0z" fill="#fff" /><path d={haze(pm)} fill="#000" /></mask>
      <circle cx="50" cy="50" r="50" mask={`url(#${id})`} />
      {number && <><text className="small" x="50" y="15">PM2.5</text><text x="50" y="42">{number}</text></>}
      {label && <text className="small" x="50" y="53">{label}</text>}
    </svg>
  );
}
