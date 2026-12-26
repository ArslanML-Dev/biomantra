// The next 24 hours as coloured bars: drag through them or press play and the page's photo follows.
import type { Lang } from "../api";
import { bandOf, clock, dayClock, isToday, type Hour, type Window } from "../air";
import { categoryName } from "../i18n";
import { PauseIcon, PlayIcon } from "../icons";

const TONES = ["", "a", "b", "c", "d"]; // bar colour per advice tier 1-4
type Props = { hours: Hour[]; best: Window | null; at: number; playing: boolean; onPlay: () => void; onPick: (i: number) => void; lang: Lang };

export default function HourBar({ hours, best, at, playing, onPlay, onPick, lang }: Props) {
  const hi = lang === "hi";
  const top = Math.max(60, ...hours.map((h) => h.pm25));
  const now = hours[at], band = categoryName(lang, bandOf(now.pm25).name);
  const feels = now.feels === undefined ? "" : hi ? `, ${now.feels.toFixed(0)}° जैसा` : `, feels like ${now.feels.toFixed(0)}°C`;
  const when = isToday(now.t) ? clock(now.t, lang) : dayClock(now.t, lang);
  const marks = [0, 6, 12, 18, 23].filter((k) => k < hours.length).map((k) => hours[k]);
  return (
    <div className="hourbar">
      <button className="play" onClick={onPlay} aria-label={playing ? (hi ? "रोकें" : "Pause") : hi ? "24 घंटे चलाएँ" : "Play the 24 hours"}>{playing ? <PauseIcon /> : <PlayIcon />}</button>
      <p className="read"><b>{now.pm25.toFixed(0)}</b><span>{band}<small>{hi ? `PM2.5, ${when}` : `PM2.5 at ${when}`}{feels}</small></span></p>
      <div className="track24">
        <div className="bars" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${hours.length}, 1fr)` }}>
          {hours.map((h, i) => (
            <i key={h.t} style={{ height: `${Math.max(9, (h.pm25 / top) * 100)}%` }}
              className={`${TONES[bandOf(h.pm25).tier]}${i === at ? " on" : ""}${best && h.t >= best.start && new Date(h.t) < new Date(best.end) ? " best" : ""}`} />
          ))}
        </div>
        <div className="ticks" aria-hidden="true">{marks.map((h, i) => <span key={h.t}>{i ? clock(h.t, lang) : hi ? "अभी" : "Now"}</span>)}</div>
        <input type="range" min={0} max={hours.length - 1} value={at} onChange={(e) => onPick(Number(e.target.value))}
          aria-label={hi ? "घंटा चुनें" : "Hour"} aria-valuetext={`${when}, ${now.pm25.toFixed(0)}, ${band}${feels}`} />
      </div>
    </div>
  );
}

/** The same 24 hours as a thin strip, with a stretch marked. */
export function Strip({ hours, from, length }: { hours: Hour[]; from: number; length: number }) {
  return <i className="strip" aria-hidden="true">{hours.map((h, i) => <u key={h.t} className={`${TONES[bandOf(h.pm25).tier]}${i >= from && i < from + length ? " in" : ""}`} />)}</i>;
}
