// The pictures of the picture view, drawn like the labels on old Indian matchboxes: thick ink lines, few flat colours.
import type { ReactNode } from "react";

const INK = "#10251c", CREAM = "#fff3d6", SUN = "#ffc02e", RED = "#e2452b", LEAF = "#35b06a", DEEP = "#0f6b46", BLUE = "#3f9be0", SKY = "#bfe6f5", SKIN = "#a8683f", EARTH = "#8a5230", GREY = "#8d9a94";

/** A person from the waist up: head at 0,0. `mask` covers the mouth, `mood` 1 smiles and -1 is unhappy. */
export function Head({ mood = 1, mask, turban = RED }: { mood?: number; mask?: boolean; turban?: string }) {
  return (
    <g>
      <path d="M-13-2v9a13 13 0 0 0 26 0v-9z" fill={SKIN} />
      <path d="M-17-2C-22-22-6-27 2-24 17-24 20-10 16-2 6-7-6-7-17-2z" fill={turban} />
      <path d="M-15-9C-4-16 8-16 17-9M-9-20C0-19 9-17 15-12" fill="none" />
      <path d="M-5 3v.1M6 3v.1" strokeWidth={4} />
      {mask ? <path d="M-13 6Q0 3 13 6L9 17Q0 22-9 17z" fill="#fff" /> : <path d={`M-5 ${mood > 0 ? 10 : 13}Q0 ${mood > 0 ? 16 : mood < 0 ? 8 : 13} 6 ${mood > 0 ? 10 : 13}`} fill="none" />}
    </g>
  );
}
const Sapling = ({ x = 60, y = 84, s = 1 }: { x?: number; y?: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}><path d="M0 0V-34" fill="none" /><path d="M0-20C-22-18-28-34-26-42-10-42 0-34 0-20zM0-30C2-48 14-54 26-52 27-38 16-28 0-30z" fill={LEAF} /></g>
);
export const BigTree = ({ x = 60, y = 100, s = 1 }: { x?: number; y?: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}><path d="M-6 0L-4-34H5L8 0z" fill={EARTH} /><path d="M-10-32C-34-28-40-52-24-60-24-80 6-86 14-70 34-70 40-44 24-36 16-28-2-28-10-32z" fill={LEAF} /><path d="M-14-52q6 6 12 0M4-60q6 6 12 0M2-42q6 6 12 0" fill="none" stroke={DEEP} /></g>
);
const Flame = ({ x = 60, y = 96, s = 1 }: { x?: number; y?: number; s?: number }) => (
  <g transform={`translate(${x} ${y}) scale(${s})`}><g className="flick"><path d="M-22 0C-34-22-14-28-14-46 0-40 0-30 4-24 8-30 8-34 8-38 28-22 26-8 20 0z" fill={RED} /><path d="M-10 0C-14-12-2-16-2-26 10-16 12-8 9 0z" fill={SUN} /></g></g>
);
const Cloud = ({ x = 60, y = 50, s = 1, fill = CREAM }: { x?: number; y?: number; s?: number; fill?: string }) => (
  <path transform={`translate(${x} ${y}) scale(${s})`} d="M-28 14C-44 14-44-8-28-9-26-28 4-32 11-15 30-20 42 12 22 14z" fill={fill} />
);
const Drops = ({ y = 72, n = 3 }: { y?: number; n?: number }) => <g className="rainy">{Array.from({ length: n }, (_, i) => <path key={i} d={`M${60 + (i - (n - 1) / 2) * 17} ${y}c-8 11-6 17 0 17s8-6 0-17z`} fill={BLUE} />)}</g>;
const Sunny = ({ x = 60, y = 60, r = 20 }: { x?: number; y?: number; r?: number }) => (
  <g transform={`translate(${x} ${y})`}><g className="turn"><path d={Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5; return `M${(Math.cos(a) * (r + 7)).toFixed(1)} ${(Math.sin(a) * (r + 7)).toFixed(1)}L${(Math.cos(a) * (r + 17)).toFixed(1)} ${(Math.sin(a) * (r + 17)).toFixed(1)}`; }).join("")} fill="none" strokeWidth={5} /></g><circle r={r} fill={SUN} /></g>
);
const Waves = ({ y, fill = BLUE }: { y: number; fill?: string }) => <path d={`M8 ${y}q9-9 17 0t17 0 17 0 17 0 17 0 19 0V108H8z`} fill={fill} />;
const Phone = ({ fill = "#fff" }: { fill?: string }) => <path d="M34 26C40 20 46 20 50 26L57 38C60 43 58 47 53 51 57 62 63 68 73 72 77 67 81 66 86 69L97 76C102 80 102 86 97 91 86 102 66 98 46 78 26 58 22 38 34 26z" fill={fill} />;
const Bin = ({ x, fill, children }: { x: number; fill: string; children: ReactNode }) => <g transform={`translate(${x} 0)`}><path d="M-19 50h38l-4 48h-30z" fill={fill} /><path d="M-23 42h46v8h-46z" fill={fill} />{children}</g>;
const Hut = ({ x = 60, y = 96, s = 1 }: { x?: number; y?: number; s?: number }) => <g transform={`translate(${x} ${y}) scale(${s})`}><path d="M-24-30h48V0h-48z" fill={CREAM} /><path d="M-34-28L0-56 34-28z" fill={RED} /><path d="M-7 0v-18H7V0" fill={EARTH} /></g>;

const PICTURES = {
  // front page
  report: <><path d="M20 42h20l7-11h26l7 11h20v52H20z" fill={CREAM} /><circle cx="60" cy="66" r="20" fill={SKY} /><circle cx="60" cy="66" r="10" fill={INK} /><path d="M86 51v.1" stroke={RED} strokeWidth={8} /></>,
  good: <><path d="M44 60Q60 50 76 60L72 70H48z" fill={EARTH} /><Sapling y={58} s={0.95} /><path d="M18 72C30 66 40 70 48 78 56 84 64 84 72 78 80 70 90 66 102 72 96 90 80 102 60 102S24 90 18 72z" fill={SKIN} /><path d="M60 84v16M34 76q10 4 16 14M86 76q-10 4-16 14" fill="none" /></>,
  change: <><g transform="translate(24 60) scale(.62)"><Head /></g><path d="M42 62h14M50 54l8 8-8 8" fill="none" strokeWidth={5} />{[[76, 34], [100, 34], [76, 62], [100, 62], [76, 90], [100, 90]].map(([x, y], i) => <g key={i} transform={`translate(${x} ${y}) scale(.48)`}><Head turban={[SUN, RED, LEAF, BLUE, RED, SUN][i]} /></g>)}</>,
  sky: <><Sunny x={76} y={44} r={16} /><Cloud x={52} y={62} s={1.05} /><Drops y={82} /></>,
  ours: <BigTree y={106} s={1.12} />,
  help: <Phone />,
  // problems
  smoke: <><path className="puff" d="M54 44C40 40 44 24 56 26 58 10 80 12 78 26 92 28 88 44 76 42 72 50 58 50 54 44z" fill={GREY} /><Flame y={98} s={1.05} /><path d="M28 98h64M36 106l48-10" strokeWidth={6} stroke={EARTH} /></>,
  waste: <><path d="M14 98C16 78 30 74 38 62 46 48 68 46 78 60 88 68 104 78 106 98z" fill={GREY} /><path d="M36 88l14-18 12 14z" fill={RED} /><path d="M66 90V66h12v24z" fill={BLUE} /><path d="M69 66v-7h6v7" fill={CREAM} /><path d="M84 94c0-10 14-10 14 0z" fill={SUN} /><path d="M50 36q5-6 0-12M64 34q5-6 0-12M78 38q5-6 0-12" fill="none" /></>,
  water: <><path d="M20 32h42c14 0 20 8 20 20H66c0-5-2-6-6-6H20z" fill={CREAM} /><path d="M38 32V20M28 20h20" strokeWidth={6} /><path className="rainy" d="M74 60c-9 12-7 19 0 19s9-7 0-19z" fill={EARTH} /><path d="M50 84h48l-6 22H56z" fill="#a37a44" /><path d="M68 94l12 8M80 94l-12 8" strokeWidth={4} /></>,
  drain: <><path d="M10 78q9-9 17 0t17 0 17 0 17 0 17 0 15 0V108H10z" fill="#7a6a35" /><path d="M34 70h52v14H34z" fill={GREY} /><path d="M46 70v14M60 70v14M74 70v14" /><path d="M40 70l10-22 16 14zM62 68V44h14v24z" fill={RED} /><path d="M65 44v-7h8v7" fill={CREAM} /><path d="M22 40l8 6 8-6M30 46v6M88 28l8 6 8-6M96 34v6" fill="none" /><path d="M24 96q6 5 12 0M80 98q6 5 12 0" fill="none" /></>,
  tree: <><path d="M46 104l3-20 9 4 8-5 4 21z" fill={EARTH} /><g transform="rotate(38 58 84)"><BigTree x={60} y={82} s={0.8} /></g><path d="M20 92L44 76" strokeWidth={6} stroke={EARTH} /><path d="M38 66l14 14-8 10C38 84 34 76 38 66z" fill={CREAM} /></>,
  // good deeds
  sapling: <><path d="M22 100c4-16 20-20 38-20s34 4 38 20z" fill={EARTH} /><Sapling y={82} s={1.25} /></>,
  cleanup: <><path d="M84 14L56 62" strokeWidth={7} stroke={EARTH} /><path d="M44 58l22 12-6 34C42 104 26 94 20 84z" fill={SUN} /><path d="M50 70L36 92M58 74l-8 26" fill="none" /><path d="M86 66l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" fill={CREAM} /></>,
  segregated_bin: <><Bin x={34} fill={LEAF}><path d="M-9 74C-9 62 6 60 10 62 11 74 2 82-9 74zM-9 74l9-6" fill={CREAM} /></Bin><Bin x={86} fill={BLUE}><path d="M-6 88V68h12v20zM-3 68v-6h6v6" fill={CREAM} /></Bin><path d="M28 34c-4-12 8-16 12-8 6 2 4 10-2 10z" fill={SUN} /><path d="M78 36V20h16v16z" fill={CREAM} /></>,
  // weather
  sun: <Sunny r={23} />,
  cloud: <><Cloud x={74} y={46} s={0.8} fill={SKY} /><Cloud x={52} y={70} s={1.2} /></>,
  fog: <path d="M20 36h64M34 52h70M16 68h72M32 84h64" strokeWidth={9} stroke={CREAM} />,
  wet: <><Cloud y={52} s={1.25} /><Drops y={76} /></>,
  rain: <><Cloud y={40} s={1.25} fill={GREY} /><Drops y={62} n={5} /><Waves y={92} /></>,
  storm: <><Cloud y={46} s={1.3} fill={GREY} /><path className="flash" d="M62 56L42 86h14l-8 24 28-34H62l10-20z" fill={SUN} /></>,
  heat: <><Sunny x={82} y={36} r={16} /><g transform="translate(44 70) scale(1.35)"><Head mood={-1} /></g><path className="rainy" d="M70 64c-5 7-4 11 0 11s5-4 0-11z" fill={BLUE} /></>,
  wind: <path d="M14 46h58a12 12 0 1 0-12-12M14 64h80a13 13 0 1 1-13 13M14 82h40a10 10 0 1 1-10 10" fill="none" strokeWidth={7} />,
  cold: <><path d="M60 16v88M22 38l76 44M22 82l76-44M50 24l10 10 10-10M50 96l10-10 10 10" fill="none" strokeWidth={6} stroke={CREAM} /></>,
  // emergencies
  breath: <><path d="M60 22v34M60 52l-12 10M60 52l12 10" fill="none" strokeWidth={6} /><path d="M50 42C30 44 18 70 20 92 22 104 34 102 44 96 52 92 50 70 50 42zM70 42C90 44 102 70 100 92 98 104 86 102 76 96 68 92 70 70 70 42z" fill="#f0897c" /></>,
  flood: <><Hut y={86} s={1.05} /><Waves y={80} /></>,
  fire: <><Hut y={104} s={1.1} /><Flame x={60} y={58} s={0.95} /></>,
  // signs people choose
  mango: <><path d="M62 30C92 30 104 60 88 84 74 104 40 102 30 82 22 64 36 60 44 46 48 38 52 30 62 30z" fill={SUN} /><path d="M62 30C62 22 66 18 72 14" fill="none" strokeWidth={5} /><path d="M66 24C80 10 96 14 104 20 94 32 78 34 66 24z" fill={LEAF} /></>,
  kite: <><path d="M60 12L96 50 60 88 24 50z" fill={RED} /><path d="M60 12L96 50H60z" fill={SUN} /><path d="M24 50h36v38z" fill={BLUE} /><path d="M60 88q-16 8 0 14t4 12" fill="none" /></>,
  fish: <><path d="M84 60L106 40V80z" fill={RED} /><path d="M14 60C30 32 66 32 88 60 66 88 30 88 14 60z" fill={BLUE} /><path d="M44 42q10 18 0 36M58 52q7 8 0 16M70 54q5 6 0 12" fill="none" /><path d="M30 55v.1" strokeWidth={7} /></>,
  butterfly: <><path d="M60 58C48 24 16 20 16 40 16 58 40 62 60 60M60 58C72 24 104 20 104 40 104 58 80 62 60 60" fill="#ff8a5c" /><path d="M60 60C40 62 24 74 32 90 42 104 58 84 60 62M60 60C80 62 96 74 88 90 78 104 62 84 60 62" fill={SUN} /><path d="M60 46v40" strokeWidth={8} /><path d="M58 44Q54 30 46 28M62 44Q66 30 74 28" fill="none" /></>,
  pot: <><path d="M44 30h32l-4 14C104 52 100 104 60 104S16 52 48 44z" fill="#c9683a" /><path d="M38 24h44v8H38z" fill="#c9683a" /><path d="M26 68q8-9 17 0t17 0 17 0 17 0" fill="none" stroke={CREAM} strokeWidth={5} /></>,
  marigold: <><path d="M60 84v26M60 102q14 0 20-10" fill="none" strokeWidth={5} stroke={DEEP} />{[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <circle key={a} cx={60 + 24 * Math.cos((a * Math.PI) / 180)} cy={52 + 24 * Math.sin((a * Math.PI) / 180)} r="13" fill="#ff8f1f" />)}<circle cx="60" cy="52" r="18" fill={SUN} /></>,
  // one to many
  straw: <><path d="M60 24C82 40 98 70 100 100H20C22 70 38 40 60 24z" fill={SUN} /><path d="M60 26v72M46 44L34 98M74 44l12 54M52 60l-4 38M68 60l4 38" fill="none" /><path d="M36 60q24 10 48 0" fill="none" stroke={EARTH} strokeWidth={6} /></>,
  roof: <><Hut x={48} y={104} s={1.15} /><path d="M86 66v24" stroke={BLUE} strokeWidth={6} /><path d="M74 88h30l-4 18H78z" fill={BLUE} /><Drops y={14} /></>,
  shade: <><BigTree x={66} y={104} s={1.1} /><path d="M18 104h84" strokeWidth={5} /></>,
  // answers
  yes: <path d="M24 62l24 26 50-56" fill="none" stroke={CREAM} strokeWidth={14} />,
  eyes: <><path d="M12 60C32 28 88 28 108 60 88 92 32 92 12 60z" fill="#fff" /><circle cx="60" cy="60" r="19" fill={EARTH} /><circle cx="60" cy="60" r="8" fill={INK} /></>,
  retake: <><path d="M92 74A35 35 0 1 1 86 36" fill="none" strokeWidth={9} /><path d="M92 14V40H66" fill="none" strokeWidth={9} /></>,
  far: <><path d="M60 104C86 76 94 60 94 46a34 34 0 1 0-68 0c0 14 8 30 34 58z" fill={RED} /><path d="M46 34l28 26M74 34L46 60" stroke="#fff" strokeWidth={8} /></>,
} satisfies Record<string, ReactNode>;

export type PictureName = keyof typeof PICTURES;
export default function Picture({ name }: { name: PictureName }) {
  return <svg className="pic" viewBox="0 0 120 120" stroke={INK} strokeWidth={3.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PICTURES[name]}</svg>;
}
export const pictureNames = Object.keys(PICTURES) as PictureName[];
