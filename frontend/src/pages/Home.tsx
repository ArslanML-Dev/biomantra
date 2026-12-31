// Today: a real view of the area in the air of each hour, one box for what you want to do, and the community tree, and the shortest way to everything else.
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { api, cachedForecast, factsOf, type Forecast, type Hotspot, type Lang, type Stats } from "../api";
import { TOO_HOT, TOO_HOT_FOR_EFFORT, bandOf, cleanest, clock, dateTime, heatMissing, hottest, hourIn, isToday, span, type Hour, type Window } from "../air";
import { understand, type Wish } from "../ask";
import { shareCard } from "../card";
import { categoryName, t } from "../i18n";
import AiBrief from "../components/AiBrief";
import HourBar, { Strip, Ticks } from "../components/HourBar";
import Listen from "../components/Listen";
import PlacePicker from "../components/PlacePicker";
import PmChart from "../components/PmChart";
import Say from "../components/Say";
import View, { type ViewHandle } from "../components/View";
import Sky from "../components/Sky";
import Tree from "../components/Tree";
import { StepBar, kindName, placeName, stepOf, stepText } from "../components/ReportSteps";
import { useToast } from "../components/Toast";
import { reducedMotion } from "../components/hooks";
import { usePull } from "../components/usePull";
import { ArrowIcon, BookIcon, IndiaIcon, LungsIcon, PauseIcon, PlanIcon, PlayIcon, RoofIcon, ShareIcon, SoundIcon } from "../icons";
import { chosenPlace, fetchHours, inModelArea, placeLabel, type Place } from "../places";
import { KINDS, addToPlan, cleanestPlan, dose, feelsDuring, heatLimit, heatOf, meanDuring, offsetOf, slotAt, timeAt, type Activity, type Kind, type Who } from "../plan";
import { outlookFacts, outlookFor } from "../tomorrow";
import { dayName, fetchWeek, risksOf, type Day } from "../week";

const RETRY_SECONDS = [5, 10, 20, 30]; // automatic retries while the free server wakes up
const REFRESH_MS = 30 * 60 * 1000; // refresh the air every 30 min while the tab is visible

type Words = [string, string]; // English, Hindi
const TOOLS: { to: string; icon: typeof PlanIcon; name: Words; note: Words }[] = [
  { to: "/learn", icon: BookIcon, name: ["In plain words", "आसान शब्दों में"], note: ["What the experts say, and what to do", "विशेषज्ञ क्या कहते हैं, और क्या करें"] },
  { to: "/plan", icon: PlanIcon, name: ["Plan my day", "दिन की योजना"], note: ["Miss the worst dust and heat", "ज़्यादा धूल और गर्मी से बचें"] },
  { to: "/air", icon: IndiaIcon, name: ["Air near and far", "पास और दूर की हवा"], note: ["Your air now, and India on a map", "आपकी हवा अभी, और भारत नक्शे पर"] },
  { to: "/roof", icon: RoofIcon, name: ["Your roof", "आपकी छत"], note: ["Rainwater and solar it could give", "कितना पानी और बिजली दे सकती है"] },
  { to: "/help", icon: LungsIcon, name: ["Help now", "अभी मदद"], note: ["Breathing, heat, storm, water, fire", "साँस, लू, तूफ़ान, पानी, आग"] },
];

/** A picture with today's answer about it, and where to go next. */
function World({ name, title, children, links }: { name: "heat" | "water" | "life"; title: string; children: ReactNode; links: [string, string][] }) {
  return (
    <section className={`world ${name}`}>
      <picture><source media="(max-width: 759px)" srcSet={`/photos/${name}-tall.webp`} /><img src={`/photos/${name}.webp`} alt="" loading="lazy" /></picture>
      <div className="words"><h2>{title}</h2>{children}</div>
      <nav aria-label={title}>{links.map(([to, text]) => <Link key={to} to={to}>{text}<ArrowIcon /></Link>)}</nav>
    </section>
  );
}

/** What the heat of the next 24 hours feels like: a title and a line. */
function heatWords(hours: Hour[], hi: boolean, lang: Lang): [string, string] {
  const top = hours.reduce<Hour | null>((a, h) => (h.feels !== undefined && h.feels > (a?.feels ?? -99) ? h : a), null);
  if (!top) return hi ? ["धरती की गर्मी", "गर्मी का अनुमान अभी नहीं मिल रहा।"] : ["The heat of the ground", "The heat forecast is not available right now."];
  const degrees = top.feels!.toFixed(0), when = clock(top.t, lang);
  if (top.feels! >= TOO_HOT) return hi ? [`${when} बजे ${degrees}° जैसी गर्मी`, "यह ख़तरनाक है। छाँव या अंदर रहें, और प्यास लगने से पहले पानी पिएँ।"] : [`It will feel like ${degrees}° at ${when}`, "That is dangerous. Stay in the shade or indoors, and drink water before you feel thirsty."];
  if (top.feels! >= TOO_HOT_FOR_EFFORT) return hi ? [`${when} बजे ${degrees}° जैसा लगेगा`, "भारी काम और खेल सुबह या शाम को रखें।"] : [`It will feel like ${degrees}° at ${when}`, "Keep hard work and sport for the morning or evening."];
  return hi ? ["आज गर्मी से ख़तरा नहीं", `सबसे गर्म ${when} बजे लगेगा, लगभग ${degrees}°।`] : ["No dangerous heat today", `The warmest it will feel is ${degrees}°, around ${when}.`];
}

/** The rain of the next seven days: a title and a line. */
function rainWords(days: Day[] | null, hi: boolean, lang: Lang): [string, string] {
  const known = days?.filter((d) => d.rain !== null) ?? [];
  if (!known.length) return hi ? ["आने वाली बारिश", "बारिश का अनुमान अभी नहीं मिल रहा।"] : ["The rain to come", "The rain forecast is not available right now."];
  const sum = known.reduce((a, d) => a + d.rain!, 0), most = known.reduce((a, d) => (d.rain! > a.rain! ? d : a));
  if (sum < 1) return hi ? ["इस हफ़्ते बारिश नहीं", "पानी बचाकर चलाएँ। देखें आपकी छत साल भर में कितना पानी जमा कर सकती है।"] : ["No rain this week", "Make the stored water last, and see how much your roof could collect in a year."];
  return hi ? [`इस हफ़्ते ${sum.toFixed(0)} मिमी बारिश`, `सबसे ज़्यादा ${dayName(most.date, lang)} को। हर वर्ग मीटर छत पर ${sum.toFixed(0)} लीटर पानी गिरेगा।`]
    : [`${sum.toFixed(0)} mm of rain this week`, `Most of it falls on ${dayName(most.date, lang)}. That is ${sum.toFixed(0)} litres on every square metre of roof.`];
}

// Who is going out: [name, hours they need, advice per CPCB tier 1 (good) to 4 (very poor or worse)]. Awareness only.
const PEOPLE: { kind: Kind; who: Who; name: [string, string]; hours: number; advice: [string, string][] }[] = [
  { kind: "walk", who: "adult", name: ["Most people", "ज़्यादातर लोग"], hours: 2, advice: [
    ["The air is fine. Go whenever you like.", "हवा ठीक है। जब चाहें जाएँ।"],
    ["Fine for most people. Take long walks in these hours.", "ज़्यादातर लोगों के लिए ठीक। लंबी सैर इसी समय करें।"],
    ["Keep it short, and carry an N95.", "कम समय रहें और N95 साथ रखें।"],
    ["Go only if you need to, with an N95.", "ज़रूरत हो तभी N95 पहनकर जाएँ।"]] },
  { kind: "run", who: "adult", name: ["A run or a game", "दौड़ या खेल"], hours: 1, advice: [
    ["Good for a run or a game.", "दौड़ या खेल के लिए अच्छा।"],
    ["Ease off if your chest feels tight.", "सीने में असहजता हो तो रुकें।"],
    ["Keep it easy. Hard breathing pulls in more dust.", "हल्की कसरत करें। तेज़ साँस से ज़्यादा धूल अंदर जाती है।"],
    ["Train indoors instead.", "आज अंदर ही कसरत करें।"]] },
  { kind: "play", who: "child", name: ["Children playing", "बच्चों का खेल"], hours: 3, advice: [
    ["A good day to play outside.", "बाहर खेलने के लिए अच्छा दिन।"],
    ["Fine outside. Keep long play to these hours.", "बाहर ठीक है। लंबा खेल इसी समय रखें।"],
    ["Keep it short. Indoors is better at other times.", "कम समय रखें। बाकी समय अंदर बेहतर है।"],
    ["Keep children indoors, with the windows closed.", "बच्चों को अंदर रखें, खिड़कियाँ बंद।"]] },
  { kind: "walk", who: "adult", name: ["Asthma, or older people", "दमा या बुज़ुर्ग"], hours: 2, advice: [
    ["Good air. Carry your usual medicine as always.", "हवा अच्छी है। अपनी दवा हमेशा की तरह साथ रखें।"],
    ["Avoid long or hard effort outside.", "बाहर लंबी या भारी मेहनत न करें।"],
    ["Short and slow, with medicine close and a well-fitted N95.", "धीरे और कम समय, दवा पास और ठीक से लगा N95।"],
    ["Stay in with the windows closed. See a doctor for any breathing trouble.", "खिड़कियाँ बंद रखकर अंदर रहें। साँस में तकलीफ़ हो तो डॉक्टर से मिलें।"]] },
];

/** What to do about tomorrow, by CPCB tier. Awareness only. */
const TOMORROW: Words[] = [
  ["A good day for work and play outside.", "बाहर काम और खेल के लिए अच्छा दिन।"],
  ["Take rests during heavy work outside.", "बाहर भारी काम के बीच आराम करें।"],
  ["Keep time outside short, and wear an N95 that fits.", "बाहर कम समय रहें, और ठीक से लगा N95 पहनें।"],
  ["Keep children and older people indoors. Wear an N95 if you must go out.", "बच्चों और बुज़ुर्गों को अंदर रखें। जाना ही हो तो N95 पहनें।"],
];

/** The big answer for the day, from the best two hours. */
function answer(best: Window | null, hours: Hour[], lang: Lang): string {
  const hi = lang === "hi";
  if (!best) return hi ? "आज की हवा" : "The air today";
  const worst = Math.max(...hours.slice(0, 24).map((h) => h.pm25));
  const hot = (hottest(hours.slice(0, 24)) ?? 0) >= TOO_HOT;
  if (worst <= 60 && !hot) return hi ? "बाहर जाएँ, हवा ठीक है" : "Go out any time, the air is fine";
  const day = isToday(best.start) ? "" : hi ? "कल " : " tomorrow";
  if (best.pm25 > 120 || (best.feels ?? 0) >= TOO_HOT) return hi ? `अंदर रहें, या ${day}${span(best, lang)} के बीच निकलें` : `Stay in, or go out ${span(best, lang)}${day}`;
  return hi ? `${day}${span(best, lang)} के बीच बाहर जाएँ` : `Go out between ${span(best, lang, "and")}${day}`;
}

/** The forecast, kept fresh: retries while the server wakes up and refreshes every 30 minutes. */
function useForecast(lang: Lang, wanted: boolean) {
  const [forecast, setForecast] = useState<Forecast | null>(() => cachedForecast(lang));
  const [error, setError] = useState("");
  const [slow, setSlow] = useState(false); // still loading after 4 s: the free server is probably waking up
  const [attempt, setAttempt] = useState(0);
  const [countdown, setCountdown] = useState(0);
  const failures = useRef(0);

  useEffect(() => {
    if (!wanted) return;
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
  }, [lang, attempt, wanted]);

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

type Told = { big: string; line: string; activity: Omit<Activity, "id">; who: Who; at: number; better: { slot: number; text: string } | null };

const halfClock = (d: Date, lang: Lang) => d.toLocaleTimeString(lang === "hi" ? "hi-IN" : "en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).replace(":00", "");

/** The answer to "cricket at 5 with kids": what the air is then, and whether another time is clearly better. */
function tell(wish: Wish, hours: Hour[], lang: Lang): Told {
  const hi = lang === "hi", i = hi ? 1 : 0;
  const base = { id: 1, kind: wish.kind, minutes: wish.minutes, mask: wish.mask };
  const best = cleanestPlan([{ ...base, slot: 28 }], hours, wish.who)[0].slot;
  const slot = wish.slot === null ? best : wish.slot < 0 ? slotAt(0, hours) : wish.slot;
  const a: Activity = { ...base, slot };
  const from = offsetOf(slot, hours), start = timeAt(from, hours), pm = meanDuring(a, hours), band = bandOf(pm);
  const mine = dose(a, from, hours, wish.who), least = dose({ ...a }, offsetOf(best, hours), hours, wish.who);
  const less = Math.round((1 - least / mine) * 100);
  const feels = feelsDuring(a, from, hours), heat = heatOf(a, from, hours), then = offsetOf(best, hours);
  const cooler = heatOf(a, then, hours) < heat, feelsThen = feelsDuring(a, then, hours);
  const day = (d: Date) => (isToday(d.toISOString()) ? "" : hi ? " कल" : " tomorrow");
  const bestStart = timeAt(offsetOf(best, hours), hours), bestWhen = `${halfClock(bestStart, lang)}${day(bestStart)}`;
  const name = KINDS[wish.kind].name[i], when = `${halfClock(start, lang)}${day(start)}`;
  const verdict = heat ? (hi ? "ज़्यादा गर्मी है" : "is too hot") : band.tier === 1 ? (hi ? "ठीक है" : "is fine") : band.tier === 2 ? (hi ? "चलेगा, पर आराम से" : "is okay, take it easy") : band.tier === 3 ? (hi ? "कम रखें" : "is better kept short") : hi ? "न करें" : "is best skipped";
  const kid = wish.who === "child" ? (hi ? "बच्चे की" : "A child") : hi ? "आपकी" : "You";
  return {
    big: wish.slot === null ? (hi ? `${name} के लिए सबसे अच्छा समय ${when}` : `${name}: ${when} is the best time`) : hi ? `${when} ${name.toLowerCase()}: ${verdict}` : `${name} at ${when} ${verdict}`,
    line: hi ? `तब PM2.5 ${pm.toFixed(0)} है, ${categoryName(lang, band.name)}। ${kid} साँस में लगभग ${mine.toFixed(0)} µg धूल जाएगी।${feels === undefined ? "" : ` ${feels.toFixed(0)}° जैसा लगेगा।`}`
      : `PM2.5 is ${pm.toFixed(0)} then, ${band.name.toLowerCase()}. ${kid} would breathe in about ${mine.toFixed(0)} µg of dust${wish.mask ? " with an N95 that fits" : ""}.${feels === undefined ? "" : ` It feels like ${feels.toFixed(0)}°C.`}`,
    activity: { kind: a.kind, slot, minutes: a.minutes, mask: a.mask }, who: wish.who, at: Math.min(hours.length - 1, Math.floor(from / 2)),
    better: wish.slot !== null && cooler ? { slot: best, text: hi ? `${bestWhen} पर ${feelsThen?.toFixed(0)}° जैसा` : `${bestWhen} feels like ${feelsThen?.toFixed(0)}°C` }
      : wish.slot !== null && !heat && less >= 8 ? { slot: best, text: hi ? `${bestWhen} पर ${less}% कम` : `${bestWhen} means ${less}% less` } : null,
  };
}

/** Hourly PM2.5 for a place, straight from Open-Meteo, so the page never waits for our own server. */
function useHours(place: Place) {
  const [hours, setHours] = useState<Hour[]>([]);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    fetchHours([place]).then(([h]) => { if (live) { setHours(h); setFailed(!h.length); } }).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [place, tries]);
  useEffect(() => {
    const id = setInterval(() => document.visibilityState === "visible" && setTries((n) => n + 1), REFRESH_MS);
    return () => clearInterval(id);
  }, []);
  return { hours, failed, retry: () => setTries((n) => n + 1) };
}

export default function Home({ lang, onAsk }: { lang: Lang; onAsk: (question: string) => void }) {
  const hi = lang === "hi", i = hi ? 1 : 0;
  const toast = useToast();
  const navigate = useNavigate();
  const view = useRef<ViewHandle>(null);
  const [place, setPlace] = useState<Place>(chosenPlace);
  const air = useHours(place);
  const { forecast, error, slow, countdown, retry } = useForecast(lang, inModelArea(place));
  const [spots, setSpots] = useState<Hotspot[] | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [picked, setPicked] = useState<number | null>(null); // hour chosen on the bar
  const [shown, setShown] = useState(0); // hour the opening has reached
  const [playing, setPlaying] = useState(false);
  const [wish, setWish] = useState<Wish | null>(null);

  const all = air.hours, hours = useMemo(() => all.slice(0, 24), [all]);
  const best = useMemo(() => cleanest(hours, 2), [hours]);
  const bestAt = best ? hours.findIndex((h) => h.t === best.start) : 0;
  const told = useMemo(() => (wish && all.length >= 24 ? tell(wish, all, lang) : null), [wish, all, lang]);

  const [days, setDays] = useState<Day[] | null>(null);
  const warned = days?.slice(0, 3).find((d) => risksOf(d).some((r) => r.kind !== "heat")) ?? null; // the first dangerous day of the next three; today's heat is already in the line above
  useEffect(() => {
    let live = true;
    setDays(null);
    fetchWeek(place).then((w) => live && setDays(w.days)).catch(() => undefined);
    return () => { live = false; };
  }, [place]);
  useEffect(() => { api.hotspots().then(setSpots).catch(() => undefined); api.stats().then(setStats).catch(() => undefined); }, []);

  // Opening: the hours pass once over the photo and stop at the best one.
  useEffect(() => {
    if (!hours.length) return;
    if (reducedMotion()) { setShown(bestAt); return; }
    let n = 0;
    setShown(0);
    const id = setInterval(() => { if (n >= bestAt) clearInterval(id); else setShown(++n); }, Math.max(110, 2600 / Math.max(1, bestAt)));
    return () => clearInterval(id);
  }, [hours, bestAt]);
  useEffect(() => { if (told) { setPlaying(false); setPicked(Math.min(23, told.at)); } }, [told]);

  const at = Math.min(picked ?? shown, Math.max(0, hours.length - 1));
  const atRef = useRef(at);
  atRef.current = at;
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => { const n = atRef.current + 1; if (n >= hours.length) setPlaying(false); else setPicked(n); }, 420);
    return () => clearInterval(id);
  }, [playing, hours.length]);
  usePull(() => { air.retry(); retry(); toast(hi ? "हवा फिर से देखी जा रही है" : "Checking the air again"); });
  const play = () => { if (!playing && at >= hours.length - 1) setPicked(0); setPlaying(!playing); };

  const pm = hours[at]?.pm25 ?? 60;
  const worst = hours.reduce<Hour | null>((a, h) => (!a || h.pm25 > a.pm25 ? h : a), null);
  const peak = hours.reduce<Hour | null>((a, h) => ((h.feels ?? -99) > (a?.feels ?? TOO_HOT - 0.01) ? h : a), null); // the hottest hour, if it is dangerous
  const big = told?.big ?? (hours.length ? answer(best, hours, lang) : hi ? "आज की हवा" : "When to go outside today");
  const heatLine = !peak || told ? "" : hi ? ` ${clock(peak.t, lang)} बजे ${peak.feels!.toFixed(0)}° जैसी गर्मी लगेगी, धूप से दूर रहें।` : ` It feels like ${peak.feels!.toFixed(0)}°C around ${clock(peak.t, lang)}, so stay out of the sun then.`;
  const line = (told?.line ?? (best && worst
    ? hi ? `तब PM2.5 ${best.pm25.toFixed(0)} है, ${categoryName(lang, bandOf(best.pm25).name)}। सबसे ख़राब ${clock(worst.t, lang)} बजे, ${worst.pm25.toFixed(0)}।`
      : `PM2.5 is ${best.pm25.toFixed(0)} then, ${bandOf(best.pm25).name.toLowerCase()}. The worst is ${worst.pm25.toFixed(0)}, around ${clock(worst.t, lang)}.`
    : air.failed ? (hi ? "घंटेवार हवा अभी नहीं मिल रही।" : "The hourly air is not available right now.") : hi ? "हवा देखी जा रही है…" : "Checking the air…")) + heatLine + (heatMissing(hours, lang) && ` ${heatMissing(hours, lang)}`);

  const say = (words: string) => {
    const asked = understand(words);
    if (asked.type === "page") navigate(asked.to);
    else if (asked.type === "question") onAsk(asked.text);
    else { setWish(asked.wish); if (!all.length) toast(hi ? "हवा अभी लोड हो रही है" : "Still loading the air"); }
  };
  const [params, setParams] = useSearchParams();
  useEffect(() => { const words = params.get("say"); if (words) { say(words); setParams({}, { replace: true }); } }, [params]); // eslint-disable-line react-hooks/exhaustive-deps -- a sentence typed in Search
  const keep = () => { if (told) { addToPlan(told.activity, told.who); navigate("/plan"); } };
  const share = async () => {
    try {
      const done = await shareCard(view.current?.picture(1080, 1350) ?? null, { place: placeLabel(place, hi), big, line, pm, band: categoryName(lang, bandOf(pm).name), hi });
      if (done === "saved") toast(hi ? "तस्वीर सेव हुई" : "Picture saved");
    } catch { /* the person closed the share sheet */ }
  };

  const own = inModelArea(place), outlook = !own && all.length ? outlookFor(place) : null;
  const lately = (forecast?.history ?? []).slice(-24);
  const lastDay = lately.length ? lately.reduce((sum, h) => sum + h.pm25, 0) / lately.length : forecast?.pm25_now ?? 0;
  const tomorrow = forecast && categoryName(lang, forecast.category);
  const leaves = stats?.actions.approved ?? 0;
  const clean = spots?.filter((s) => !s.open).length ?? 0;
  const latest = spots?.filter((s) => s.open && s.kind === "water").at(-1) ?? spots?.filter((s) => s.open && s.kind === "smoke").at(-1) ?? spots?.filter((s) => s.open).at(-1) ?? spots?.at(-1);

  const [heatTitle, heatNote] = heatWords(hours, hi, lang), [rainTitle, rainNote] = rainWords(days, hi, lang);

  return (
    <>
      <View ref={view} photo="tree" pm={pm} hour={hours[at] ? hourIn(hours[at].t) + 0.5 : 15} lang={lang} title={told?.big ?? (hi ? "अपनी जगह को लेवल अप करो" : "Level up where you live")} className="today"
        foot={hours.length > 1 && <HourBar hours={hours} best={best} at={at} onPick={(n) => { setPlaying(false); setPicked(n); }} lang={lang} />}>
        <p className="pullnote" aria-hidden="true">{hi ? "छोड़ें, हवा फिर देखें" : "Let go to check again"}</p>
        <p className="lead" aria-live="polite">{!told && <strong>{big}.</strong>} {line} {air.failed && !hours.length && <button className="plain" onClick={air.retry}>{t(lang, "retry")}</button>}</p>
        <PlacePicker lang={lang} place={place} onPlace={(p) => { setPicked(null); setWish(null); setPlace(p); }} />
        <div className="row after">
          {told ? (
            <>
              {told.better && <button className="btn" onClick={() => setWish({ ...wish!, slot: told.better!.slot })}>{told.better.text}</button>}
              <button className="plain" onClick={keep}>{hi ? "योजना में रखें" : "Add to my plan"}</button>
              <button className="plain" onClick={() => { setWish(null); setPicked(null); }}>{hi ? "हटाएँ" : "Clear"}</button>
            </>
          ) : <Link className="easydoor" to="/easy"><SoundIcon />{hi ? "चित्रों और आवाज़ में" : "In pictures and voice"}</Link>}
          {hours.length > 1 && <button className="plain" onClick={play}>{playing ? <PauseIcon /> : <PlayIcon />}{playing ? (hi ? "रोकें" : "Pause") : hi ? "24 घंटे चलाएँ" : "Play 24 hours"}</button>}
          {hours.length > 0 && <Listen lang={lang} text={`${big}. ${line}`} />}
          {hours.length > 0 && <button className="plain" onClick={() => void share()}><ShareIcon />{hi ? "शेयर" : "Share"}</button>}
        </div>
      </View>

      {warned && <div className="wrap"><p className="urgentnote">{risksOf(warned).filter((r) => r.kind !== "heat").map((r) => <span key={r.kind}><b>{dayName(warned.date, lang)}: {r.name[i]}.</b> {r.todo[i]} </span>)}<Link to="/week">{hi ? "पूरा हफ़्ता देखें" : "See the week ahead"}</Link></p></div>}
      <Sky as="h2" title={leaves ? (hi ? `मिलकर ${leaves} पत्ते उगाए` : `We have grown ${leaves} ${leaves === 1 ? "leaf" : "leaves"} together`) : hi ? "इस पेड़ को पत्ते हम देंगे" : "This tree gets its leaves from us"}
        art={<Tree counts={stats?.approved_by_type ?? {}} lang={lang} />}>
        <p>{hi ? "पौधा लगाएँ, कोई जगह साफ़ करें, कचरा अलग करें या समस्या बताएँ। जाँची हुई हर फ़ोटो एक पत्ता है।" : "Plant a sapling, clean a spot, sort your waste or report a problem. Every checked photo is one leaf."}
          {stats && !leaves && (hi ? " पहला पत्ता आपका हो सकता है।" : " The first one can be yours.")}</p>
        <div className="row">
          <Link className="btn" to="/act">{hi ? "एक पत्ता जोड़ें" : "Add a leaf"}</Link>
          <Link className="plain" to="/community">{hi ? "इससे आपको क्या मिलता है" : "What it gives you and the place"}</Link>
        </div>
      </Sky>
      <nav className="index" aria-label={hi ? "आप क्या करना चाहते हैं" : "What do you need"}>
        {TOOLS.map(({ to, icon: Icon, name, note }) => <Link key={to} to={to}><Icon /><strong>{name[i]}</strong><span>{note[i]}</span></Link>)}
      </nav>

      {hours.length > 3 && (
        <section className="band wrap">
          <Say lang={lang} onSay={(words) => { say(words); window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" }); }} />
          <div className="spread">
            <h2>{hi ? "कौन बाहर जा रहा है?" : "Who is going out?"}</h2>
            <p>{hi ? "हर किसी का सही समय अलग है, धूल और गर्मी दोनों देखकर। चुनें और ऊपर वह घंटा देखें।" : "Each needs a different stretch, away from the worst dust and heat. Tap one to see that hour in the picture above."}</p>
          </div>
          <ul className="people">
            {PEOPLE.map((p) => {
              const limit = heatLimit(KINDS[p.kind].effort), w = cleanest(hours, p.hours, limit), from = hours.findIndex((h) => h.t === w?.start);
              return w && (
                <li key={p.name[0]}><button onClick={() => { setWish(null); setPlaying(false); setPicked(from); window.scrollTo({ top: 0, behavior: reducedMotion() ? "auto" : "smooth" }); }}>
                  <strong>{p.name[i]}</strong>
                  <b>{span(w, lang)}{!isToday(w.start) && <small>{hi ? " कल" : " tomorrow"}</small>}</b>
                  <Strip hours={hours} from={from} length={p.hours} />
                  <span>{(w.feels ?? 0) >= limit ? (hi ? "तब भी गर्मी ज़्यादा है। छाँव या अंदर रहें, पानी पिएँ।" : "Too hot even then. Stay in the shade or indoors, and drink water.") : p.advice[bandOf(w.pm25).tier - 1][i]}</span></button></li>
              );
            })}
            <li className="hours"><Ticks hours={hours} lang={lang} /></li>
          </ul>
        </section>
      )}

      {!own ? outlook && (
        <section className={`band tomorrow tone${bandOf(outlook.tomorrow).tier}`}>
          <div className="wrap split handoff">
            <div className="figure">{outlook.tomorrow.toFixed(0)}
              <small>{hi ? `कल का औसत PM2.5, µg/m³। ${categoryName(lang, bandOf(outlook.tomorrow).name)}।` : `Average PM2.5 tomorrow, in µg/m³. ${bandOf(outlook.tomorrow).name}.`}</small></div>
            <div>
              <h2>{outlook.way === "worse" ? (hi ? "कल हवा और ख़राब होगी" : "Tomorrow gets worse") : outlook.way === "better" ? (hi ? "कल हवा बेहतर होगी" : "Tomorrow gets better") : hi ? "कल भी ऐसी ही हवा" : "Tomorrow stays the same"}</h2>
              <p>{hi ? `${placeLabel(place, true)} में आज का औसत ${outlook.today.toFixed(0)} है।` : `Today's average in ${place.name === "Where I am" ? "your area" : place.name} is ${outlook.today.toFixed(0)}.`} {TOMORROW[bandOf(outlook.tomorrow).tier - 1][i]}</p>
              <p className="note">{hi ? "Open-Meteo के CAMS मॉडल से, इलाक़े का औसत। हमारा अपना मॉडल सिर्फ़ ग्रेटर नोएडा के लिए सीखा है।" : "From Open-Meteo's CAMS model, an average for the area. Our own model is trained for Greater Noida only."} {t(lang, "awareness")}</p>
            </div>
          </div>
        </section>
      ) : forecast ? (
        <section className={`band tomorrow tone${bandOf(forecast.pm25_tomorrow).tier}`}>
          <div className="wrap split handoff">
            <div className="figure">{forecast.pm25_tomorrow.toFixed(0)}
              <small>{hi ? `कल का PM2.5, µg/m³। ${tomorrow}।` : `PM2.5 tomorrow, in µg/m³. ${tomorrow}.`}</small></div>
            <div>
              <h2>{forecast.pm25_tomorrow > lastDay * 1.1 ? (hi ? "कल हवा और ख़राब होगी" : "Tomorrow gets worse")
                : forecast.pm25_tomorrow < lastDay * 0.9 ? (hi ? "कल हवा बेहतर होगी" : "Tomorrow gets better")
                  : (hi ? "कल भी ऐसी ही हवा" : "Tomorrow stays the same")}</h2>
              <p>{forecast.reason} {forecast.tip}</p>
              <p className="note">
                {hi ? `ग्रेटर नोएडा के घंटेवार आँकड़ों पर सीखा LightGBM मॉडल। पिछले दिनों की जाँच में यह CAMS हवा मॉडल से औसतन ${(forecast.model.cams_mae ?? forecast.model.test_mae).toFixed(0)} µg/m³ अलग रहा। पास के ज़मीनी मापक केंद्र से औसतन ${forecast.model.station_mae?.toFixed(0) ?? "38"} µg/m³ अलग रहा।`
                  : `From a LightGBM model trained on hourly data for Greater Noida. Tested on past days, it was off by ${(forecast.model.cams_mae ?? forecast.model.test_mae).toFixed(0)} µg/m³ on average from the CAMS air model. It was off by ${forecast.model.station_mae?.toFixed(0) ?? "38"} µg/m³ on average from the nearest ground station.`}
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
      ) : (
        <section className="band"><div className="wrap" aria-busy={!error}>
          <h2>{hi ? "कल की हवा" : "Tomorrow's air"}</h2>
          {error ? <p role="alert">{error} {countdown > 0 ? `${t(lang, "retryIn")} ${countdown} s` : <button className="plain" onClick={retry}>{t(lang, "retry")}</button>}</p>
            : <><p>{slow ? t(lang, "waking") : hi ? "हमारा मॉडल हिसाब लगा रहा है…" : "Our model is working it out…"}</p><div className="skel big" /><div className="skel" /></>}
        </div></section>
      )}

      {own ? forecast && <AiBrief facts={{ ...factsOf(forecast), place: "Greater Noida, Uttar Pradesh" }} lang={lang} /> : outlook && <AiBrief facts={outlookFacts(place, outlook)} lang={lang} />}

      <div className="worlds">
        <World name="heat" title={heatTitle} links={[["/week", hi ? "आगे के 7 दिन" : "The week ahead"], ["/help?what=heat", hi ? "लू लगे तो क्या करें" : "If heat makes someone ill"]]}><p>{heatNote}</p></World>
        <World name="water" title={rainTitle} links={[["/roof", hi ? "आपकी छत कितना पानी दे सकती है" : "What your roof could collect"], ["/act?kind=water", hi ? "गंदे पानी की रिपोर्ट" : "Report bad water"]]}><p>{rainNote}</p></World>
        <World name="life" title={spots?.length ? (hi ? `${spots.length} में से ${clean} समस्याएँ हल` : `${clean} of ${spots.length} problems solved`) : hi ? "आसपास कुछ बिगड़ा दिखा?" : "Seen something spoiling your area?"}
          links={[["/act", hi ? "रिपोर्ट करें" : "Report a problem"], ["/reports", hi ? "सभी रिपोर्टें" : "See all reports"]]}>
          <p>{hi ? "जलता कचरा, टूटी पाइप, बंद नाली, कटते पेड़। हर रिपोर्ट तब तक यहाँ रहती है जब तक फ़ोटो से साबित न हो कि समस्या हल हुई।"
            : "Burning waste, a leaking pipe, a blocked drain, trees being cut. Every report is followed here until a photo proves it is solved."}</p>
          {latest && (
            <Link className="latest" to={`/reports?id=${latest.id}`}>
              <h3>{placeName(latest, lang)}</h3><span>{kindName(latest, lang)}. {stepText(latest, lang)}{latest.open && latest.kind === "water" && (hi ? "। यहाँ का पानी उबालकर पिएँ।" : ". Boil the water here before you drink it.")}</span><StepBar done={stepOf(latest)} />
            </Link>
          )}
        </World>
      </div>
    </>
  );
}
