// The cleaner way: the same trip on foot, by cycle or by road, with the dust each one means for every hour you could leave.
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { bandOf, clock, dayClock, heatMissing, isToday, type Hour } from "../air";
import type { Lang } from "../api";
import Listen from "../components/Listen";
import SpotPicker from "../components/SpotPicker";
import { categoryName, t } from "../i18n";
import { distance } from "../near";
import { CAMPUS, fetchHours, placeLabel, type Place } from "../places";
import { calendarLink } from "../plan";
import { MODES, bestHour, between, findSpots, findWays, mapsLink, wayDose, wayFeels, wayHeat, type Mode, type Way } from "../routes";

const WayMap = lazy(() => import("../components/WayMap")); // the map library is large, so it loads only when there is a way to show
const TONES = ["", "a", "b", "c", "d"];

/** "1 h 20 min" */
const lasts = (min: number, hi: boolean) => [min >= 60 && `${Math.floor(min / 60)} ${hi ? "घंटे" : "h"}`, (min % 60 || min < 60) && `${min % 60} ${hi ? "मिनट" : "min"}`].filter(Boolean).join(" ");

const times = (n: number) => n.toFixed(n < 5 ? 1 : 0);

/** A place kept in the address bar as "lat,lon,name", or plain words from the sentence box that still need looking up. */
function parse(value: string | null): Place | string | null {
  if (!value) return null;
  const m = value.match(/^(-?\d+\.\d+),(-?\d+\.\d+),(.*)$/);
  return m ? { lat: Number(m[1]), lon: Number(m[2]), name: m[3] } : value;
}
const keep = (p: Place) => `${p.lat.toFixed(5)},${p.lon.toFixed(5)},${p.name}`;

export default function Go({ lang }: { lang: Lang }) {
  const hi = lang === "hi", i = hi ? 1 : 0;
  const [params, setParams] = useSearchParams();
  const [from, setFrom] = useState<Place | null>(null);
  const [to, setTo] = useState<Place | null>(null);
  const [ways, setWays] = useState<Way[] | null>(null);
  const [hours, setHours] = useState<Hour[] | null>(null);
  const [mode, setMode] = useState<Mode>("walk");
  const [at, setAt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [tries, setTries] = useState(0);

  // Read both ends from the address, looking up words when that is all there is.
  useEffect(() => {
    let live = true;
    const find = async (value: string | null, or: Place | null) => {
      const p = parse(value);
      if (typeof p !== "string") return p ?? or;
      if (/^(campus|college|hostel|here|कैंपस|कॉलेज)$/i.test(p)) return CAMPUS;
      const [first] = await findSpots(p);
      if (!first) throw new Error(hi ? `"${p}" नहीं मिला। दूसरा नाम लिखें।` : `We couldn't find "${p}". Try another name.`);
      return first;
    };
    setError("");
    Promise.all([find(params.get("from"), CAMPUS), find(params.get("to"), null)])
      .then(([a, b]) => { if (live) { setFrom(a); setTo(b); } })
      .catch((e: Error) => {
        if (!live) return;
        if (!params.get("from")) setFrom(CAMPUS); // keep the start when only the other end was not found
        setError(e.message.startsWith("Open-Meteo") || e.name !== "Error" ? (hi ? "खोज अभी नहीं चल रही।" : "Place search isn't working right now.") : e.message);
      });
    return () => { live = false; };
  }, [params]); // eslint-disable-line react-hooks/exhaustive-deps -- a language change needs no new search

  useEffect(() => {
    if (!from || !to) return;
    let live = true;
    setBusy(true); setError(""); setWays(null);
    Promise.all([findWays(from, to), fetchHours([from, to])]).then(([found, [a, b]]) => {
      if (!live) return;
      const air = between(a, b);
      setWays(found);
      setHours(air);
      setMode(found[0].mode);
      setAt(0);
    }).catch(() => live && setError(hi ? "रास्ता अभी नहीं मिल रहा। फिर कोशिश करें।" : "We couldn't get the way there right now. Please try again."))
      .finally(() => live && setBusy(false));
    return () => { live = false; };
  }, [from, to, tries]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = (key: "from" | "to", p: Place) => setParams((old) => { const next = new URLSearchParams(old); next.set(key, keep(p)); return next; }, { replace: true });

  const way = ways?.find((w) => w.mode === mode) ?? null;
  const day = useMemo(() => (way && hours ? hours.slice(0, 24).map((_, k) => wayDose(way, k, hours)) : []), [way, hours]);
  const best = way && hours ? bestHour(way, hours) : 0;
  const least = ways && hours ? Math.min(...ways.map((w) => wayDose(w, at, hours))) : 0;
  const top = Math.max(...day, 1);
  const label = (h: Hour) => (isToday(h.t) ? clock(h.t, lang) : dayClock(h.t, lang));
  const less = day.length ? Math.round((1 - day[best] / day[at]) * 100) : 0;
  const feels = way && hours ? wayFeels(way, at, hours) : undefined, feelsBest = way && hours ? wayFeels(way, best, hours) : undefined;
  const heatNow = way && hours ? wayHeat(way, at, hours) : 0;
  const cooler = !!way && !!hours && wayHeat(way, best, hours) < heatNow; // the heat is the reason to wait, not the dust
  const move = cooler || (less >= 5 && !!way && !!hours && wayHeat(way, best, hours) <= heatNow);
  const advice = way && hours && (cooler
    ? hi ? `तब ${feels?.toFixed(0)}° जैसी गर्मी लगेगी, इस तरह जाने के लिए ज़्यादा है। ${label(hours[best])} पर निकलें, तब ${feelsBest?.toFixed(0)}° जैसा होगा।`
      : `It feels like ${feels?.toFixed(0)}°C then, too hot to travel this way. Leave at ${label(hours[best])}, when it feels like ${feelsBest?.toFixed(0)}°C.`
    : heatNow ? hi ? `पूरे दिन बहुत गर्मी है (${feels?.toFixed(0)}° जैसी)। हो सके तो न जाएँ, या पानी साथ रखें और छाँव में रुकें।`
      : `It is too hot for this all day (feels like ${feels?.toFixed(0)}°C). Put it off if you can, or carry water and rest in the shade.`
    : move
    ? hi ? `${label(hours[best])} पर निकलें तो ${less}% कम धूल साँस में जाएगी।` : `Leave at ${label(hours[best])} and you breathe in ${less}% less dust.`
    : hi ? "यही निकलने का सबसे अच्छा समय है।" : "This is about the best time to leave.");

  return (
    <>
      <section className="view road">
        <img src="/photos/road-small.webp" srcSet="/photos/road-small.webp 800w, /photos/road.webp 1600w" sizes="100vw" alt="" />
        <div className="wrap">
          <div className="words">
            <h1>{hi ? "साफ़ रास्ता, सही समय" : "The cleaner way there"}</h1>
            <p className="lead">{hi ? "पैदल, साइकिल या कैब। देखें किसमें कम धूल साँस में जाती है और धूल और गर्मी से बचने के लिए कब निकलें।" : "On foot, by cycle or by cab. See which one puts less dust in your lungs, and when to leave to miss the worst dust and heat."}</p>
          </div>
          <form className="ends2" onSubmit={(e) => e.preventDefault()}>
            <SpotPicker label={hi ? "कहाँ से" : "From"} lang={lang} spot={from} onSpot={(p) => change("from", p)} />
            <SpotPicker label={hi ? "कहाँ तक" : "To"} lang={lang} spot={to} onSpot={(p) => change("to", p)} hint={hi ? "जैसे परी चौक" : "For example, Pari Chowk"} />
          </form>
          <p className="credit">{hi ? "नोएडा-ग्रेटर नोएडा एक्सप्रेसवे" : "The Greater Noida expressway"}. Photo: ⌡K, CC BY-SA 2.0</p>
        </div>
      </section>
      <div className="wrap gopage">
        {!to && !error && (
          <div className="try dark">
            <span>{hi ? "आज़माएँ:" : "Try:"}</span>
            {([["Pari Chowk", "परी चौक"], ["Botanical Garden Metro Station", "बॉटनिकल गार्डन मेट्रो"], ["India Expo Mart", "इंडिया एक्सपो मार्ट"]] as const).map((x) => <button key={x[0]} onClick={() => setParams({ to: x[0] })}>{x[i]}</button>)}
          </div>
        )}
        {error && <p className="bad" role="alert">{error} <button className="plain" onClick={() => setTries((n) => n + 1)}>{t(lang, "retry")}</button></p>}
        {busy && <div className="desk go" aria-busy="true"><div className="modes"><div className="skel card" /><div className="skel card" /><div className="skel card" /></div><div className="mapbox skel" /></div>}
        {ways && way && hours && from && to && (
          <div className="desk go handoff">
            <div>
              <div className="modes" role="radiogroup" aria-label={hi ? "कैसे जाएँगे" : "How you travel"}>
                {ways.map((w) => {
                  const d = wayDose(w, at, hours);
                  return (
                    <button key={w.mode} role="radio" aria-checked={w.mode === mode} onClick={() => setMode(w.mode)}>
                      <strong>{MODES[w.mode].name[i]}</strong>
                      <span>{lasts(w.minutes, hi)}, {distance(w.metres, hi)}</span>
                      <b>{d.toFixed(0)}<small> µg</small></b>
                      <em>{d <= least * 1.02 ? (hi ? "सबसे कम धूल" : "Least dust") : hi ? `${times(d / least)} गुना` : `${times(d / least)} times as much`}</em>
                    </button>
                  );
                })}
              </div>
              <h2>{hi ? "कब निकलेंगे?" : "When will you leave?"}</h2>
              <div className="leave">
                <div className="bars" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${day.length}, 1fr)` }}>
                  {day.map((d, k) => <i key={k} className={`${TONES[bandOf(hours[k].pm25).tier]}${k === at ? " on" : ""}${k === best ? " best" : ""}`} style={{ height: `${Math.max(8, (d / top) * 100)}%` }} />)}
                </div>
                <div className="ticks" aria-hidden="true">{[0, 6, 12, 18, 23].filter((k) => k < day.length).map((k) => <span key={k}>{k ? clock(hours[k].t, lang) : hi ? "अभी" : "Now"}</span>)}</div>
                <input type="range" min={0} max={day.length - 1} value={at} onChange={(e) => setAt(Number(e.target.value))} aria-label={hi ? "निकलने का समय" : "Time you leave"}
                  aria-valuetext={`${label(hours[at])}, ${day[at].toFixed(0)} µg`} />
              </div>
              <p className="sum2" aria-live="polite"><b>{at === 0 ? (hi ? "अभी" : "Now") : label(hours[at])}</b>: {day[at].toFixed(0)} µg. {categoryName(lang, bandOf(hours[at].pm25).name)}, PM2.5 {hours[at].pm25.toFixed(0)}{feels !== undefined && (hi ? `, ${feels.toFixed(0)}° जैसा` : `, feels like ${feels.toFixed(0)}°C`)}.</p>
              <p>{advice} {heatMissing(hours, lang)}</p>
              {mode === "ride" && <p className="note">{hi ? "कैब में आपको कम धूल मिलती है, पर सबकी हवा में धुआँ जुड़ता है। हवा ठीक हो तो पैदल या साइकिल से जाएँ।" : "A cab means less dust for you and more smoke for everyone else. When the air is good, walk or cycle."}</p>}
              <div className="row">
                {move && <button className="btn" onClick={() => setAt(best)}>{hi ? `${label(hours[best])} चुनें` : `Leave at ${label(hours[best])}`}</button>}
                <a className={move ? "plain" : "btn"} target="_blank" rel="noreferrer" href={mapsLink(from, to, mode)}>{hi ? "रास्ता शुरू करें" : "Start directions"}</a>
                <a className="plain" target="_blank" rel="noreferrer" href={calendarLink(hi ? `${placeLabel(to, true)} के लिए निकलें` : `Leave for ${to.name}`, new Date(hours[at].t), way.minutes, `PM2.5 ${hours[at].pm25.toFixed(0)} µg/m³. ${mapsLink(from, to, mode)}`, to.name)}>{hi ? "कैलेंडर में रखें" : "Add to calendar"}</a>
                <Listen lang={lang} text={`${MODES[mode].name[i]}, ${lasts(way.minutes, hi)}. ${advice}`} />
              </div>
            </div>
            <Suspense fallback={<div className="mapbox skel" />}><WayMap ways={ways} mode={mode} from={from} to={to} /></Suspense>
          </div>
        )}
        <p className="note end">{hi
          ? "हिसाब: रास्ते का समय (OpenStreetMap, OSRM, ट्रैफ़िक के बिना) × साँस की औसत मात्रा (US EPA) × दोनों सिरों पर PM2.5 का औसत (Open-Meteo CAMS)। कैब और ऑटो खुली खिड़की मानकर। व्यस्त सड़क के किनारे हवा इलाके के औसत से ज़्यादा ख़राब होती है। यह अनुमान है, चिकित्सा सलाह नहीं।"
          : "This is time on the way (OpenStreetMap and OSRM, without traffic) times average breathing rates (US EPA) times the PM2.5 at both ends (Open-Meteo CAMS). Autos and cabs are counted with open windows. Air beside a busy road is worse than the area average. An estimate, not medical advice."}</p>
      </div>
    </>
  );
}
