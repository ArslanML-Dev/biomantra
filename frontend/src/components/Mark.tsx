// The logo: a tree whose crown is the sun. The haze across the crown widens with the real PM2.5, as in Sun.tsx.
import { useId } from "react";
import { thickness } from "../haze";

const TREE = "M32 97C41 94 45 88 45 78C45 68 38 60 23 53C35 53 44 57 49 65C50 54 57 45 71 41C62 48 55.5 58 55.5 72C55.5 86 59 94 68 97Z";
const LINES = 3, TOP = 48, STEP = 9.5; // where the haze starts, and how far apart its lines are

/** The haze lines as one path of gaps across the lower half of the crown. */
function haze(pm: number): string {
  const wide = 2.4 + 2.6 * thickness(pm);
  return Array.from({ length: LINES }, (_, k) => `M0 ${TOP + k * STEP}h100v${(wide * (1 + k * 0.35)).toFixed(1)}H0z`).join("");
}

export default function Mark({ pm }: { pm: number }) {
  const id = useId();
  return (
    <svg className="mark" viewBox="0 0 100 100" aria-hidden="true">
      <mask id={id}><path d="M0 0h100v100H0z" fill="#fff" /><path d={haze(pm)} fill="#000" /><path d={TREE} stroke="#000" strokeWidth="6.5" strokeLinejoin="round" /></mask>
      <circle cx="50" cy="41" r="38" mask={`url(#${id})`} />
      <path d={TREE} />
    </svg>
  );
}
