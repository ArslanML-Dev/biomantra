// One person's good deed, then ten, a hundred and a thousand people doing the same, with what it gives them and everyone.
// The numbers are plain multiplication of one sourced figure; the source is written under the picture.
import { useEffect, useState, type ReactNode } from "react";
import type { Lang } from "../api";
import Picture, { Head, type PictureName } from "./pictures";
import { NAMES, type Key, type Words } from "./words";

type Story = "straw" | "rain" | "shade";
export const MANY = [1, 10, 100, 1000];
const num = (n: number) => n.toLocaleString("en-IN");
const STORIES: Record<Story, { picture: PictureName; you: (n: number) => ReactNode; all: (n: number) => ReactNode; source: Words; link: string }> = {
  // Ministry of Agriculture, Crop Residue Management guidelines 2023-24: burning 1 t of paddy straw gives 3 kg of particles; the straw holds about 25 kg of K2O.
  straw: { picture: "straw", you: (n) => <><Picture name="sapling" /><b>+{num(25 * n)} kg</b></>, all: (n) => <><Picture name="smoke" /><b>−{num(3 * n)} kg</b></>,
    source: ["One tonne of paddy straw for each farmer. Smoke dust and potash: Ministry of Agriculture, 2023-24.", "हर किसान की एक टन पराली। धूल और पोटाश के आँकड़े: कृषि मंत्रालय, 2023-24।"], link: "https://gobardhan.sbm.gov.in/assets/guidelines/Crop_Residue_Management_Guidelines_2023-24.pdf" },
  // 10 mm of rain on 50 m² is 500 litres; 80% can be kept (RAIN_CAUGHT in roof.ts).
  rain: { picture: "roof", you: (n) => <><Picture name="pot" /><b>+{num(400 * n)} L</b></>, all: () => <><Picture name="flood" /><b>↓</b></>,
    source: ["A roof of 50 square metres, 10 mm of rain, with 80% of it kept.", "50 वर्ग मीटर की छत, 10 मिमी बारिश, जिसका 80% जमा हुआ।"], link: "/roof" },
  // US EPA, Using Trees and Vegetation to Reduce Heat Islands: shaded surfaces may be 11–25 °C cooler than the peak of unshaded materials.
  shade: { picture: "shade", you: () => <><Picture name="heat" /><b>−11 to 25°</b></>, all: (n) => <><Picture name="ours" /><b>{num(n)}</b></>,
    source: ["Ground in the shade of a grown tree, against ground in full sun: US EPA.", "बड़े पेड़ की छाँव की ज़मीन, तेज़ धूप वाली ज़मीन के मुक़ाबले: अमेरिका की EPA।"], link: "https://19january2017snapshot.epa.gov/heat-islands/using-trees-and-vegetation-reduce-heat-islands_.html" },
};
const MARKS: Record<Story, ReactNode> = {
  straw: <g><path d="M5 1.200C7.400 3.200 8.700 6 9 9H1C1.300 6 2.600 3.200 5 1.200z" fill="#ffc02e" /><path d="M5 1.600V9M4.800 1.800C4 4 3.500 6 3.400 9M5.200 1.800C6 4 6.500 6 6.600 9" /><path d="M2.600 5.600Q5 6.600 7.400 5.600" stroke="#8a5230" strokeWidth={1} /></g>,
  rain: <g><path d="M2 5h6v4H2z" fill="#fff3d6" /><path d="M1 5l4-4 4 4z" fill="#e2452b" /></g>,
  shade: <g><path d="M5 9V6" /><circle cx="5" cy="4" r="3" fill="#35b06a" /></g>,
};

/** As many small marks as there are people, really counted out. */
function Crowd({ story, n }: { story: Story; n: number }) {
  const across = { 1: 1, 10: 5, 100: 15, 1000: 45 }[n]!, down = Math.ceil(n / across), size = n === 1 ? 26 : 10; // one alone keeps some empty land around it
  const order = Array.from({ length: n }, (_, i) => i), groups = Math.min(n, 25);
  return (
    <svg className="crowd" viewBox={`${n === 1 ? -8 : 0} ${n === 1 ? -4 : 0} ${across * size} ${Math.max(down * 10, n === 1 ? 14 : 0)}`} stroke="#10251c" strokeWidth={n === 1000 ? 0.7 : 0.5} strokeLinejoin="round" strokeLinecap="round" role="img" aria-label={num(n)}>
      <defs><g id={`mark-${story}`}>{MARKS[story]}</g></defs>
      {Array.from({ length: groups }, (_, g) => (
        <g key={`${story}${n}-${g}`} className="grow" style={{ animationDelay: `${g * 24}ms` }}>
          {order.filter((i) => i % groups === g).map((i) => <use key={i} href={`#mark-${story}`} x={(i % across) * 10} y={Math.floor(i / across) * 10} />)}
        </g>
      ))}
    </svg>
  );
}

export default function Change({ lang, story, onStory, onTell }: { lang: Lang; story: Story; onStory: (s: Story) => void; onTell: (keys: Key[]) => void }) {
  const [step, setStep] = useState(0);
  const i = lang === "hi" ? 1 : 0, n = MANY[step], s = STORIES[story];
  useEffect(() => setStep(0), [story]);
  const go = (next: number) => { setStep(next); onTell([`${story}${next}` as Key, ...(next === 3 ? ["begin" as Key] : [])]); };
  return (
    <>
      <div className="stories">{(Object.keys(STORIES) as Story[]).map((k) => <button key={k} className={`tile t-${k}`} aria-pressed={k === story} aria-label={NAMES[k][i]} onClick={() => { onStory(k); setStep(0); onTell([`${k}0`]); }}><Picture name={STORIES[k].picture} /></button>)}</div>
      <div className={`stage ${story}`}><Crowd story={story} n={n} /></div>
      <div className="many" role="group" aria-label={i ? "कितने लोग" : "How many people"}>
        {MANY.map((m, k) => <button key={m} aria-pressed={k === step} onClick={() => go(k)}>
          <svg viewBox="0 0 64 40" stroke="#10251c" strokeWidth={5} strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">{(k ? [[16, .6], [48, .6], [32, .85]] : [[32, .85]]).map(([x, z], a) => <g key={a} transform={`translate(${x} 22) scale(${z})`}><Head turban={["#ffc02e", "#35b06a", "#e2452b"][k ? a : 2]} /></g>)}</svg>
          <b>{num(m)}</b></button>)}
      </div>
      <div className="gives" aria-live="polite">
        <div><span>{i ? "आपको" : "For you"}</span>{s.you(n)}</div>
        <div><span>{i ? "सबको" : "For everyone"}</span>{s.all(n)}</div>
      </div>
      <p className="small">{s.source[i]} <a href={s.link} target={s.link.startsWith("/") ? undefined : "_blank"} rel="noreferrer">{i ? "देखें" : "See it"}</a></p>
    </>
  );
}
export type { Story };
