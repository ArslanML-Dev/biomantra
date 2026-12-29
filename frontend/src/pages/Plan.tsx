// Plan my day: slide each activity through the next 24 hours and watch how much PM2.5 lands on the filter paper and how hot it is.
import Tabs from "../components/Tabs";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import type { Lang } from "../api";
import { bandOf, heatMissing, isToday, type Hour } from "../air";
import { heatBand } from "../environment";
import { categoryName, t } from "../i18n";
import FilterPaper, { GRAIN_UG } from "../components/FilterPaper";
import PlacePicker from "../components/PlacePicker";
import { useToast } from "../components/Toast";
import { CloseIcon } from "../icons";
import { chosenPlace, fetchHours, placeLabel, type Place } from "../places";
import { KINDS, SLOTS, WHO_DAY, calendarLink, cleanestPlan, dose, feelsDuring, heatOf, meanDuring, offsetOf, savePlan, savedPlan, slotAt, timeAt, totalDose, totalHeat,
  type Activity, type Kind, type Who } from "../plan";
import Sky from "../components/Sky";

const TONES = ["", "a", "b", "c", "d"]; // bar shade per advice tier 1-4
const MOST_ACTIVITIES = 6;

/** "2:30 pm" in India time. */
const halfClock = (d: Date, lang: Lang) =>
  d.toLocaleTimeString(lang === "hi" ? "hi-IN" : "en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

/** "1 h 30 min". */
const length = (minutes: number, hi: boolean) => {
  const h = Math.floor(minutes / 60), m = minutes % 60;
  return [h && `${h} ${hi ? "घंटे" : "h"}`, m && `${m} ${hi ? "मिनट" : "min"}`].filter(Boolean).join(" ");
};

type RowProps = { a: Activity; hours: Hour[]; who: Who; lang: Lang; place: Place; onChange: (a: Activity) => void; onRemove: () => void };

/** One activity: its name and length, a track to slide it along, and what it means. */
function Row({ a, hours, who, lang, place, onChange, onRemove }: RowProps) {
  const hi = lang === "hi" ? 1 : 0;
  const track = useRef<HTMLDivElement>(null);
  const grip = useRef<number | null>(null); // where on the block the finger holds it, in half hours
  const n = a.minutes / 30;
  const day = hours.slice(0, 24), top = Math.max(60, ...day.map((h) => h.pm25));
  const offset = Math.min(offsetOf(a.slot, hours), SLOTS - n);
  const name = KINDS[a.kind].name[hi];
  const pm = meanDuring(a, hours), band = categoryName(lang, bandOf(pm).name);
  const feels = feelsDuring(a, offset, hours), hot = heatOf(a, offset, hours) > 0;
  const start = timeAt(offset, hours), end = timeAt(offset + n, hours);
  const when = `${halfClock(start, lang)} ${hi ? "से" : "to"} ${halfClock(end, lang)}`;
  const later = isToday(start.toISOString()) ? "" : hi ? ", कल" : ", tomorrow";

  const move = (next: number) => onChange({ ...a, slot: slotAt(Math.max(0, Math.min(SLOTS - n, next)), hours) });
  const at = (e: PointerEvent) => { const box = track.current!.getBoundingClientRect(); return ((e.clientX - box.left) / box.width) * SLOTS; };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const x = at(e);
    grip.current = x >= offset && x <= offset + n ? x - offset : n / 2;
    move(Math.round(x - grip.current));
  };
  const lean = (deg: number) => track.current?.style.setProperty("--lean", `${deg}deg`);
  const drag = (e: PointerEvent) => {
    if (grip.current === null) return;
    move(Math.round(at(e) - grip.current));
    lean(Math.max(-9, Math.min(9, e.movementX * 1.4))); // the block leans the way it is pulled
  };
  const drop = () => { grip.current = null; lean(0); };
  const keys = (e: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 4, PageDown: -4 }[e.key];
    if (by) { e.preventDefault(); move(offset + by); }
  };

  return (
    <li className="activity">
      <div className="spread"><h3>{name}</h3>
        <button className="close" onClick={onRemove} aria-label={hi ? `${name} हटाएँ` : `Remove ${name.toLowerCase()}`}><CloseIcon /></button></div>
      <div className="slide" ref={track} onPointerDown={down} onPointerMove={drag} onPointerUp={drop} onPointerCancel={drop}>
        <div className="skyline" aria-hidden="true">
          {day.map((h, i) => <i key={h.t} className={`${TONES[bandOf(h.pm25).tier]}${i * 2 + 2 > offset && i * 2 < offset + n ? " in" : ""}`} style={{ height: `${Math.max(8, (h.pm25 / top) * 100)}%` }} />)}
        </div>
        <div className="block" style={{ left: `${(offset / SLOTS) * 100}%`, width: `${(n / SLOTS) * 100}%` }}
          role="slider" tabIndex={0} aria-label={hi ? `${name} का समय` : `Time for ${name.toLowerCase()}`} aria-valuemin={0} aria-valuemax={SLOTS - n} aria-valuenow={offset}
          aria-valuetext={`${when}${later}, ${band}${feels === undefined ? "" : hi ? `, ${feels.toFixed(0)}° जैसा` : `, feels like ${feels.toFixed(0)}°C`}`} onKeyDown={keys} />
      </div>
      <div className="ticks" aria-hidden="true">{[0, 12, 24, 36, 48].map((k) => <span key={k}>{k ? halfClock(timeAt(k, hours), lang) : hi ? "अभी" : "Now"}</span>)}</div>
      <p><b>{when}{later}</b>. {band}, {pm.toFixed(0)} µg/m³. {hi ? `साँस में ${dose(a, offset, hours, who).toFixed(0)} µg।` : `You breathe in ${dose(a, offset, hours, who).toFixed(0)} µg.`}{feels !== undefined && (hi ? ` ${feels.toFixed(0)}° जैसा लगेगा।` : ` Feels like ${feels.toFixed(0)}°C.`)}</p>
      {hot && feels !== undefined && <p className="bad">{hi ? `इस काम के लिए ज़्यादा गर्मी। ${heatBand(feels).adviceHi}` : `Too hot for this. ${heatBand(feels).advice}`}</p>}
      <div className="opts">
        <span className="stepper">
          <button disabled={a.minutes <= 30} onClick={() => onChange({ ...a, minutes: a.minutes - 30 })} aria-label={hi ? "30 मिनट कम" : "30 minutes less"}>−</button>
          <span>{length(a.minutes, !!hi)}</span>
          <button disabled={a.minutes >= 180} onClick={() => onChange({ ...a, minutes: a.minutes + 30 })} aria-label={hi ? "30 मिनट ज़्यादा" : "30 minutes more"}>+</button>
        </span>
        <label className="tick"><input type="checkbox" role="switch" className="switch" checked={a.mask} onChange={(e) => onChange({ ...a, mask: e.target.checked })} />{hi ? "N95 पहनकर" : "With an N95"}</label>
        <a className="plain" target="_blank" rel="noreferrer"
          href={calendarLink(name, start, a.minutes, hi ? `PM2.5 लगभग ${pm.toFixed(0)} µg/m³ (${band})` : `PM2.5 about ${pm.toFixed(0)} µg/m³ (${band.toLowerCase()})`, placeLabel(place, !!hi))}>{hi ? "कैलेंडर में रखें" : "Add to calendar"}</a>
      </div>
    </li>
  );
}

export default function Plan({ lang }: { lang: Lang }) {
  const hi = lang === "hi";
  const toast = useToast();
  const [place, setPlace] = useState<Place>(chosenPlace);
  const [hours, setHours] = useState<Hour[] | null>(null);
  const [error, setError] = useState("");
  const [tries, setTries] = useState(0);
  const [{ who, plan }, setSaved] = useState(savedPlan);

  useEffect(() => {
    let live = true;
    setError("");
    fetchHours([place]).then(([h]) => { if (!live) return; if (h.length < 24) throw new Error("too few hours"); setHours(h); })
      .catch(() => live && setError(hi ? "घंटेवार हवा अभी नहीं मिल रही।" : "The hourly air is not available right now."));
    return () => { live = false; };
  }, [place, tries]); // eslint-disable-line react-hooks/exhaustive-deps -- a language change needs no new data

  const update = (next: Partial<{ who: Who; plan: Activity[] }>) => setSaved((old) => { const all = { ...old, ...next }; savePlan(all); return all; });
  const add = (kind: Kind) => {
    const fresh: Activity = { id: Math.max(0, ...plan.map((a) => a.id)) + 1, kind, slot: 34, minutes: KINDS[kind].minutes, mask: false };
    update({ plan: [...plan, fresh] });
  };

  const now = hours ? totalDose(plan, hours, who) : 0;
  const better = useMemo(() => (hours ? cleanestPlan(plan, hours, who) : plan), [plan, hours, who]);
  const least = hours ? totalDose(better, hours, who) : 0;
  const saves = now - least;
  const heat = hours ? totalHeat(plan, hours) : 0, heatThen = hours ? totalHeat(better, hours) : 0;
  const cooler = heatThen < heat; // leaving the heat matters more than a little less dust
  const worthIt = cooler || (heatThen === heat && now > 0 && saves / now >= 0.03);
  const share = Math.round((now / WHO_DAY[who]) * 100);

  const undo = { label: hi ? "वापस लाएँ" : "Undo", run: () => update({ plan }) }; // back to the plan as it is now
  const removeOne = (a: Activity) => {
    update({ plan: plan.filter((p) => p.id !== a.id) });
    toast(hi ? `${KINDS[a.kind].name[1]} हटाया` : `${KINDS[a.kind].name[0]} removed`, "info", undo);
  };
  const tidy = () => {
    update({ plan: better });
    toast(cooler ? (hi ? "अब ज़्यादा गर्मी वाले समय से बाहर" : "Moved out of the worst heat") : hi ? `${saves.toFixed(0)} µg कम साँस में जाएगा` : `That is ${saves.toFixed(0)} µg less to breathe in`, "good", undo);
  };

  return (
    <>
      <Sky title={hi ? "बाहर का समय तय करें" : "Plan your time outside"}>
        <p>{hi ? "हर काम को दिन में आगे-पीछे खिसकाएँ। काग़ज़ दिखाता है कि कितनी महीन धूल साँस में जाएगी, और गर्मी ज़्यादा हो तो वह भी लिखा आता है।"
          : "Slide each activity through the day. The paper shows how much fine dust you would breathe in, and each one says if it is too hot."}</p>
        <PlacePicker lang={lang} place={place} onPlace={(p) => { setHours(null); setPlace(p); }} />
      </Sky>
    <div className="page plan">
      {error && <p role="alert">{error} <button className="plain" onClick={() => setTries((n) => n + 1)}>{t(lang, "retry")}</button></p>}
      {!hours && !error && <div className="desk" aria-busy="true"><div className="papers"><div className="skel round" /><div><div className="skel big" /><div className="skel" /></div></div><div><div className="skel tall" /><div className="skel" /><div className="skel tall" /><div className="skel" /></div></div>}
      {hours && (
        <div className="desk handoff">
          <div className="papers">
            <FilterPaper dose={now} label={hi ? `योजना में ${now.toFixed(0)} माइक्रोग्राम PM2.5` : `Filter paper with ${now.toFixed(0)} micrograms of PM2.5 on it`} />
            <div aria-live="polite">
              <p className="sum"><b>{now.toFixed(0)}</b> µg</p>
              <p>{hi ? `WHO की दिन भर की सीमा वाली हवा में 24 घंटे साँस लेने का ${share}%।` : `${share}% of what a whole day in air at the WHO limit would give you.`}</p>
              {worthIt ? <button className="btn" onClick={tidy}>{cooler ? (hi ? "ज़्यादा गर्मी से बाहर रखें" : "Move out of the worst heat") : hi ? `सबसे साफ़ समय चुनें, ${Math.round((saves / now) * 100)}% कम` : `Move to the cleanest times, ${Math.round((saves / now) * 100)}% less`}</button>
                : plan.length > 0 && (heat > 0 ? <p className="bad">{hi ? "पूरे दिन गर्मी ज़्यादा है। अंदर करें या टाल दें।" : "It is too hot for this all day. Do it indoors, or on another day."}</p>
                  : <p className="good">{hi ? "आपकी योजना सबसे अच्छे समय पर है।" : "Your plan is already at the best times."}</p>)}
              {heatMissing(hours, lang) && <p className="note">{heatMissing(hours, lang)}</p>}
            </div>
          </div>
          <div>
            <Tabs label={hi ? "किसके लिए" : "Who is it for"}>
              <button aria-pressed={who === "adult"} onClick={() => update({ who: "adult" })}>{hi ? "वयस्क" : "Adult"}</button>
              <button aria-pressed={who === "child"} onClick={() => update({ who: "child" })}>{hi ? "बच्चा, 6 से 10" : "Child, 6 to 10"}</button>
            </Tabs>
            <ul>
              {plan.map((a) => <Row key={a.id} a={a} hours={hours} who={who} lang={lang} place={place}
                onChange={(next) => update({ plan: plan.map((p) => (p.id === a.id ? next : p)) })} onRemove={() => removeOne(a)} />)}
            </ul>
            {plan.length === 0 && <p className="blank">{hi ? "नीचे से कुछ चुनकर दिन शुरू करें।" : "Nothing planned yet. Add something below."}</p>}
            {plan.length < MOST_ACTIVITIES && (
              <div className="adds" role="group" aria-label={hi ? "जोड़ें" : "Add an activity"}>
                {(Object.keys(KINDS) as Kind[]).map((k) => <button key={k} onClick={() => add(k)}>+ {KINDS[k].name[hi ? 1 : 0]}</button>)}
              </div>
            )}
            <p className="note">{hi
              ? `एक दाना = ${GRAIN_UG} µg। हिसाब: घंटेवार PM2.5 (Open-Meteo CAMS, इलाके का औसत, आपकी गली का नहीं) × साँस की औसत मात्रा (US EPA)। ठीक से लगा N95 लगभग 90% रोकता है। गर्मी: बैठने या चलने के लिए 41° और मेहनत के लिए 32° जैसा लगने से ऊपर का समय छोड़ा जाता है (NOAA हीट इंडेक्स)। यह अनुमान है, चिकित्सा सलाह नहीं।`
              : `One grain is ${GRAIN_UG} µg. It is hourly PM2.5 (Open-Meteo CAMS, an area average and not your street) times average breathing rates from the US EPA. A well-fitted N95 stops about 90%. Times that feel like 41°C or more, or 32°C for hard effort, are avoided (NOAA heat index). This is an estimate, not medical advice.`}</p>
          </div>
        </div>
      )}
    </div>
    </>
  );
}
