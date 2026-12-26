// Today: when to go outside, hour by hour, then who should go when, tomorrow's forecast and the latest report.
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, cachedForecast, type Forecast, type Hotspot, type Lang } from "../api";
import { bandOf, cleanest, clock, dateTime, dayClock, dustFor, isToday, span, type Hour, type Window } from "../air";
import { categoryName, t } from "../i18n";
import AiBrief from "../components/AiBrief";
import Listen from "../components/Listen";
import PmChart from "../components/PmChart";
import Stage from "../components/Stage";
import { StepBar, placeName, stepOf, stepText } from "../components/ReportSteps";
import { reducedMotion } from "../components/hooks";

const RETRY_SECONDS = [5, 10, 20, 30]; // automatic retries while the free server wakes up
const REFRESH_MS = 30 * 60 * 1000; // refresh the forecast every 30 min while the tab is visible

// Who is going out: [name, hours they need, advice per CPCB tier 1 (good) to 4 (very poor or worse)]. Awareness only.
const PEOPLE: { name: [string, string]; hours: number; advice: [string, string][] }[] = [
  { name: ["Most people", "ज़्यादातर लोग"], hours: 2, advice: [
    ["The air is fine. Go whenever you like.", "हवा ठीक है। जब चाहें जाएँ।"],
    ["Fine for most people. Take long walks in these hours.", "ज़्यादातर लोगों के लिए ठीक। लंबी सैर इसी समय करें।"],
    ["Keep it short, and carry an N95.", "कम समय रहें और N95 साथ रखें।"],
    ["Go only if you need to, with an N95.", "ज़रूरत हो तभी N95 पहनकर जाएँ।"]] },
  { name: ["A run or a game", "दौड़ या खेल"], hours: 1, advice: [
    ["Good for a run or a game.", "दौड़ या खेल के लिए अच्छा।"],
    ["Ease off if your chest feels tight.", "सीने में असहजता हो तो रुकें।"],
    ["Keep it easy. Hard breathing pulls in more dust.", "हल्की कसरत करें। तेज़ साँस से ज़्यादा धूल अंदर जाती है।"],
    ["Train indoors instead.", "आज अंदर ही कसरत करें।"]] },
  { name: ["Children playing", "बच्चों का खेल"], hours: 3, advice: [
    ["A good day to play outside.", "बाहर खेलने के लिए अच्छा दिन।"],
    ["Fine outside. Keep long play to these hours.", "बाहर ठीक है। लंबा खेल इसी समय रखें।"],
    ["Keep it short. Indoors is better at other times.", "कम समय रखें। बाकी समय अंदर बेहतर है।"],
    ["Keep children indoors, with the windows closed.", "बच्चों को अंदर रखें, खिड़कियाँ बंद।"]] },
  { name: ["Asthma, or older people", "दमा या बुज़ुर्ग"], hours: 2, advice: [
    ["Good air. Carry your usual medicine as always.", "हवा अच्छी है। अपनी दवा हमेशा की तरह साथ रखें।"],
    ["Avoid long or hard effort outside.", "बाहर लंबी या भारी मेहनत न करें।"],
    ["Short and slow, with medicine close and a well-fitted N95.", "धीरे और कम समय, दवा पास और ठीक से लगा N95।"],
    ["Stay in with the windows closed. See a doctor for any breathing trouble.", "खिड़कियाँ बंद रखकर अंदर रहें। साँस में तकलीफ़ हो तो डॉक्टर से मिलें।"]] },
];

/** The big answer for the day, from the cleanest two hours. */
function answer(best: Window | null, hours: Hour[], lang: Lang): string {
  const hi = lang === "hi";
  if (!best) return hi ? "आज की हवा" : "The air today";
  const worst = Math.max(...hours.slice(0, 24).map((h) => h.pm25));
  if (worst <= 60) return hi ? "बाहर जाएँ, हवा ठीक है" : "Go out any time, the air is fine";
  const day = isToday(best.start) ? "" : hi ? "कल " : " tomorrow";
  if (best.pm25 > 120) return hi ? `अंदर रहें, या ${day}${span(best, lang)} के बीच निकलें` : `Stay in, or go out ${span(best, lang)}${day}`;
  return hi ? `${day}${span(best, lang)} के बीच बाहर जाएँ` : `Go out between ${span(best, lang, "and")}${day}`;
}

/** The forecast, kept fresh: retries while the server wakes up and refreshes every 30 minutes. */
function useForecast(lang: Lang) {
  const [forecast, setForecast] = useState<Forecast | null>(() => cachedForecast(lang));
  const [error, setError] = useState("");
  const [slow, setSlow] = useState(false); // still loading after 4 s: the free server is probably waking up
  const [attempt, setAttempt] = useState(0);
  const [countdown, setCountdown] = useState(0);
  const failures = useRef(0);

  useEffect(() => {
    let live = true;
    setError("");
    setSlow(false);
    setForecast((f) => cachedForecast(lang) ?? f);
    const timer = setTimeout(() => setSlow(true), 4000);
    api.forecast(lang)
      .then((f) => { if (live) { setForecast(f); failures.current = 0; } })
      .catch((e: Error) => live && setError(e.message))
      .finally(() => clearTimeout(timer));
    return () => { live = false; clearTimeout(timer); };
  }, [lang, attempt]);

  useEffect(() => {
    if (!error || failures.current >= RETRY_SECONDS.length) return;
    let left = RETRY_SECONDS[failures.current++];
    setCountdown(left);
    const tick = setInterval(() => {
      left -= 1;
      setCountdown(left);
      if (left <= 0) { clearInterval(tick); setAttempt((n) => n + 1); }
    }, 1000);
    return () => clearInterval(tick);
  }, [error]);

  useEffect(() => {
    const id = setInterval(() => document.visibilityState === "visible" && setAttempt((n) => n + 1), REFRESH_MS);
    return () => clearInterval(id);
  }, []);

  const retry = () => { failures.current = 0; setAttempt((n) => n + 1); };
  return { forecast, error, slow, countdown, retry };
}

/** The hours as bars with a slider over them; moving it changes the dust above. */
function Hours({ hours, best, at, onPick, lang }: { hours: Hour[]; best: Window | null; at: number; onPick: (i: number) => void; lang: Lang }) {
  const hi = lang === "hi";
  const top = Math.max(60, ...hours.map((h) => h.pm25));
  const now = hours[at];
  const band = categoryName(lang, bandOf(now.pm25).name);
  const when = isToday(now.t) ? clock(now.t, lang) : dayClock(now.t, lang);
  const marks = [0, 0.25, 0.5, 0.75, 1].map((k) => hours[Math.round(k * (hours.length - 1))]);
  return (
    <div className="day">
      <div className="wrap">
        <div className="hours">
          <p className="read"><b>{now.pm25.toFixed(0)}</b><span>{band}</span><small>{hi ? `PM2.5 µg/m³, ${when}` : `µg/m³ PM2.5 at ${when}`}</small></p>
          <div className="bars" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${hours.length}, 1fr)` }}>
            {hours.map((h, i) => (
              <i key={h.t} style={{ height: `${Math.max(5, (h.pm25 / top) * 100)}%` }}
                className={i === at ? "on" : best && h.t >= best.start.slice(0, 13) && new Date(h.t) < new Date(best.end) ? "best" : undefined} />
            ))}
          </div>
          <div className="ticks" aria-hidden="true">{marks.map((h) => <span key={h.t}>{clock(h.t, lang)}</span>)}</div>
          <input type="range" min={0} max={hours.length - 1} value={at} onChange={(e) => onPick(Number(e.target.value))}
            aria-label={hi ? "घंटा चुनें" : "Hour"} aria-valuetext={`${when}, ${now.pm25.toFixed(0)}, ${band}`} />
        </div>
      </div>
    </div>
  );
}

export default function Home({ lang }: { lang: Lang }) {
  const { forecast, error, slow, countdown, retry } = useForecast(lang);
  const [spots, setSpots] = useState<Hotspot[] | null>(null);
  const [picked, setPicked] = useState<number | null>(null); // hour chosen on the slider
  const [shown, setShown] = useState(0); // hour the opening has reached
  const hi = lang === "hi";

  const hours = useMemo(() => (forecast?.outlook ?? []).slice(0, 24), [forecast]);
  const best = useMemo(() => cleanest(hours, 2), [hours]);
  const bestAt = best ? hours.findIndex((h) => new Date(h.t).getTime() === new Date(best.start).getTime()) : 0;

  useEffect(() => { api.hotspots().then(setSpots).catch(() => undefined); }, []);

  // Opening: the hours pass once and stop at the best one.
  useEffect(() => {
    if (!hours.length) return;
    if (reducedMotion()) { setShown(bestAt); return; }
    let i = 0;
    setShown(0);
    const id = setInterval(() => { if (i >= bestAt) clearInterval(id); else setShown(++i); }, Math.max(90, 1800 / Math.max(1, bestAt)));
    return () => clearInterval(id);
  }, [hours, bestAt]);

  const at = Math.min(picked ?? shown, Math.max(0, hours.length - 1));
  const pm = hours[at]?.pm25 ?? forecast?.pm25_now ?? 110;
  const worst = hours.reduce<Hour | null>((a, h) => (!a || h.pm25 > a.pm25 ? h : a), null);

  let lead: string;
  if (best && worst) {
    const a = categoryName(lang, bandOf(best.pm25).name).toLowerCase(), b = categoryName(lang, bandOf(worst.pm25).name).toLowerCase();
    lead = hi
      ? `तब हवा सबसे साफ़ है: ${best.pm25.toFixed(0)} µg/m³, ${a}। ${clock(worst.t, lang)} बजे ${worst.pm25.toFixed(0)}, ${b}। बदलाव देखने के लिए घंटे खिसकाएँ।`
      : `The air is cleanest then: ${best.pm25.toFixed(0)} µg/m³, ${a}. The worst is ${clock(worst.t, lang)}, at ${worst.pm25.toFixed(0)}, ${b}. Drag through the hours to see it change.`;
  } else if (forecast) lead = hi ? "घंटेवार जानकारी अभी उपलब्ध नहीं है।" : "The hour by hour outlook is not available right now.";
  else lead = error ? "" : t(lang, slow ? "waking" : "loading");

  const lately = (forecast?.history ?? []).slice(-24);
  const lastDay = lately.length ? lately.reduce((sum, h) => sum + h.pm25, 0) / lately.length : forecast?.pm25_now ?? 0;
  const tomorrow = forecast && categoryName(lang, forecast.category);
  const clean = spots?.filter((s) => !s.open).length ?? 0;
  const latest = spots?.filter((s) => s.open).at(-1) ?? spots?.at(-1);

  return (
    <>
      <Stage bad={dustFor(pm)} title={forecast ? answer(best, hours, lang) : hi ? "हवा देखी जा रही है" : "Checking the air"} className="today">
        {lead && <p className="lead" aria-busy={!forecast}>{lead}</p>}
        {best && (
          <div className="row">
            <Link className="btn" to="/plan">{hi ? "दिन की योजना बनाएँ" : "Plan your day"}</Link>
            <Listen lang={lang} text={`${answer(best, hours, lang)}. ${lead}`} />
          </div>
        )}
        {error && !forecast && (
          <div className="lead" role="alert">
            <p>{error}</p>
            {countdown > 0 ? <p>{t(lang, "retryIn")} {countdown} s</p> : <button className="btn" onClick={retry}>{t(lang, "retry")}</button>}
          </div>
        )}
      </Stage>
      {hours.length > 1 && <Hours hours={hours} best={best} at={at} onPick={setPicked} lang={lang} />}

      {hours.length > 3 && (
        <section className="band pollen">
          <div className="wrap">
            <h2>{hi ? "अगर बाहर जा रहे हैं" : "If you are going out"}</h2>
            <ul className="who">
              {PEOPLE.map((p) => {
                const w = cleanest(hours, p.hours);
                return w && (
                  <li key={p.name[0]}><strong>{p.name[hi ? 1 : 0]}</strong>
                    <strong>{span(w, lang)}{!isToday(w.start) && (hi ? ", कल" : " tomorrow")}</strong>
                    <p>{p.advice[bandOf(w.pm25).tier - 1][hi ? 1 : 0]}</p></li>
                );
              })}
            </ul>
            <div className="row"><Link className="plain" to="/plan">{hi ? "अपना समय खुद चुनें और देखें कितनी धूल साँस में जाएगी" : "Pick your own times and see how much dust you'd breathe in"}</Link></div>
          </div>
        </section>
      )}

      {forecast && (
        <section className="band">
          <div className="wrap split">
            <div className="figure">{forecast.pm25_tomorrow.toFixed(0)}
              <small>{hi ? `कल का PM2.5, µg/m³। ${tomorrow}।` : `PM2.5 tomorrow, in µg/m³. ${tomorrow}.`}</small></div>
            <div>
              <h2>{forecast.pm25_tomorrow > lastDay * 1.1 ? (hi ? "कल हवा और ख़राब होगी" : "Tomorrow gets worse")
                : forecast.pm25_tomorrow < lastDay * 0.9 ? (hi ? "कल हवा बेहतर होगी" : "Tomorrow gets better")
                  : (hi ? "कल भी ऐसी ही हवा" : "Tomorrow stays the same")}</h2>
              <p>{forecast.reason} {forecast.tip}</p>
              <p className="note">
                {hi ? `स्थानीय घंटेवार आँकड़ों पर सीखा LightGBM मॉडल। आम तौर पर ${forecast.model.test_mae.toFixed(0)} µg/m³ के अंदर सही।`
                  : `From a LightGBM model trained on hourly data for this area. It is usually within ${forecast.model.test_mae.toFixed(0)} µg/m³.`}
                {" "}{forecast.disclaimer} {forecast.stale && `${t(lang, "staleNote")}. `}{dateTime(forecast.generated_at, lang)}
              </p>
            </div>
            {forecast.history && forecast.history.length > 1 && (
              <div className="full">
                <h3>{hi ? "पिछले 48 घंटे" : "The last 48 hours"}</h3>
                <PmChart history={forecast.history} tomorrow={forecast.pm25_tomorrow} lang={lang} />
              </div>
            )}
          </div>
        </section>
      )}

      {forecast && <AiBrief forecast={forecast} lang={lang} />}

      <section className="band deep">
        <div className="wrap split">
          <div>
            <h2>{spots?.length ? (hi ? `${spots.length} में से ${clean} जगहें साफ़` : `${clean} of ${spots.length} spots are clean`)
              : (hi ? "कचरा दिखे तो बताएँ" : "Seen dumped waste?")}</h2>
            <p>{hi ? "जलता और फेंका हुआ कचरा कैंपस की हवा ख़राब करता है। हर रिपोर्ट तब तक यहाँ रहती है जब तक फ़ोटो से साबित न हो कि जगह साफ़ है।"
              : "Burning and dumped waste make the campus air worse. Every report is followed here until a photo proves the spot is clean."}</p>
            <div className="row">
              <Link className="btn" to="/act">{hi ? "रिपोर्ट करें" : "Report a problem"}</Link>
              <Link className="plain" to="/reports">{hi ? "सभी रिपोर्टें" : "See all reports"}</Link>
            </div>
          </div>
          {latest && (
            <Link className="latest" to={`/reports?id=${latest.id}`}>
              <h3>{placeName(latest, lang)}</h3><span>{stepText(latest, lang)}</span><StepBar done={stepOf(latest)} />
            </Link>
          )}
        </div>
      </section>
    </>
  );
}
