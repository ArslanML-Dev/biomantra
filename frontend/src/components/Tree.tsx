// The community tree. It is bare until people act: every approved photo is one leaf, coloured by what was done.
import { useMemo } from "react";
import type { ActionType, Lang } from "../api";

export const LEAVES: { type: ActionType; name: [string, string]; colour: string }[] = [
  { type: "sapling", name: ["Saplings", "पौधे"], colour: "#2f9e5b" },
  { type: "cleanup", name: ["Clean-ups", "सफ़ाई"], colour: "#ffc02e" },
  { type: "segregated_bin", name: ["Sorted waste", "अलग किया कचरा"], colour: "#7fd0f2" },
  { type: "dumping_report", name: ["Reports", "रिपोर्टें"], colour: "#ff8a5c" },
];
const DEPTH = 9;

type Spot = { x: number; y: number; turn: number };

/** The same numbers every time, so the tree keeps its shape. */
function numbers(seed: number) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
}

/** Branches as one path per thickness, and the twig ends where leaves can sit, in a mixed order. */
function grow(): { branches: string[]; spots: Spot[] } {
  const next = numbers(41), branches = Array<string>(DEPTH + 1).fill(""), spots: Spot[] = [];
  const branch = (x: number, y: number, angle: number, length: number, depth: number) => {
    const bend = angle + (next() - 0.5) * 0.5;
    const mx = x + Math.cos(bend) * length * 0.5, my = y + Math.sin(bend) * length * 0.5;
    const ex = x + Math.cos(angle) * length, ey = Math.min(y + Math.sin(angle) * length, 440);
    branches[depth] += `M${x.toFixed(1)} ${y.toFixed(1)}Q${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
    if (depth >= DEPTH - 1) spots.push({ x: ex, y: ey, turn: (angle * 180) / Math.PI + (next() - 0.5) * 70 });
    if (depth === DEPTH) return;
    const spread = 0.3 + next() * 0.24;
    for (const side of [-1, 1]) branch(ex, ey, angle + side * spread * (0.75 + next() * 0.6), length * (0.74 + next() * 0.13), depth + 1);
  };
  branch(300, 520, -Math.PI / 2, 104, 1);
  return { branches, spots: spots.map((s) => ({ s, at: next() })).sort((a, b) => a.at - b.at).map(({ s }) => s) };
}

/** How many leaves of each kind, as one list of colours. */
const coloursOf = (counts: Partial<Record<string, number>>): string[] => LEAVES.flatMap((k) => Array<string>(counts[k.type] ?? 0).fill(k.colour));

export default function Tree({ counts, lang }: { counts: Partial<Record<string, number>>; lang: Lang }) {
  const { branches, spots } = useMemo(grow, []);
  const leaves = coloursOf(counts), free = spots[leaves.length];
  return (
    <svg className="tree" viewBox="0 0 600 520" role="img" aria-label={lang === "hi" ? `पेड़ पर ${leaves.length} पत्ते` : `A tree with ${leaves.length} ${leaves.length === 1 ? "leaf" : "leaves"}`}>
      {branches.map((d, depth) => d && <path key={depth} d={d} strokeWidth={Math.max(0.8, 25 * Math.pow(0.66, depth - 1))} />)}
      {spots.slice(0, leaves.length).map((s, k) => <use key={k} href="#leaf" fill={leaves[k]} transform={`translate(${s.x.toFixed(1)} ${s.y.toFixed(1)}) rotate(${s.turn.toFixed(0)})`} />)}
      {free && <g transform={`translate(${free.x.toFixed(1)} ${free.y.toFixed(1)}) rotate(${free.turn.toFixed(0)}) scale(1.6)`}><use className="nextleaf" href="#leaf" /></g>}
      <defs><path id="leaf" d="M0 0C4-7 12-8 19-2 13 5 5 6 0 0z" /></defs>
    </svg>
  );
}
