// The picture view: Bio Mantra for people who don't read. Every page is a few big pictures, and a voice says what each one is.
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { api, type Lang, type Stats, type User } from "../api";
import { bandOf, cleanest, hourIn, type Hour } from "../air";
import { understand } from "../ask";
import Languages from "../components/Languages";
import Tree from "../components/Tree";
import { canHear, useEar } from "../ear";
import Change, { type Story } from "../easy/Change";
import Picture, { type PictureName } from "../easy/pictures";
import PlacePicker from "../components/PlacePicker";
import View from "../components/View";
import Send, { mySign, type Deed } from "../easy/Send";
import { keepEasy } from "../easy/kept";
import { hush, tell } from "../easy/voice";
import { AIR, NAMES, wordsOf, type Key } from "../easy/words";
import { STEPS, type HelpKind } from "../firstaid";
import { BackIcon, CheckIcon, HomeIcon, MaskIcon, MicIcon, PhoneIcon, PlaceIcon, SoundIcon } from "../icons";
import { useNow } from "../now";
import { chosenPlace, fetchHours, placeLabel, type Place } from "../places";
import { speak } from "../speak";
import { useTongue } from "../tongue";
import { dayName, fetchWeek, risksOf, type Day } from "../week";
import "../easy/easy.css";

type See = "report" | "good" | "change" | "sky" | "ours" | "help";
const DOORS: See[] = ["report", "good", "change", "ours", "sky", "help"];
const PROBLEMS: Deed[] = (["smoke", "waste", "water", "drain", "tree"] as const).map((kind) => ({ type: "dumping_report", kind, name: kind }));
const DEEDS: Deed[] = (["sapling", "cleanup", "segregated_bin"] as const).map((type) => ({ type, name: type }));
const HELPS: HelpKind[] = ["breath", "heat", "storm", "flood", "water", "smoke", "fire"];
const CALL: Partial<Record<HelpKind, string>> = { fire: "101" };

/** The picture of a day: its worst danger, else its rain (2.5 mm is the India Meteorological Department's limit for a rainy day), else its sky. */
function skyOf(d: Day): PictureName & ("sun" | "cloud" | "fog" | "wet" | "rain" | "storm" | "heat" | "wind" | "cold") | "drizzle" {
  const danger = risksOf(d)[0]?.kind;
  if (danger) return danger;
  if ((d.rain ?? 0) >= 2.5) return "wet";
  if ((d.rain ?? 0) >= 0.3) return "drizzle";
  return d.code === 45 || d.code === 48 ? "fog" : (d.code ?? 0) <= 1 ? "sun" : "cloud";
}
/** Which quarter of the day the cleanest two hours fall in: morning, midday, late afternoon or evening. */
function bestPart(hours: Hour[]): number | null {
  const w = cleanest(hours, 2);
  if (!w) return null;
  const middle = hourIn(w.start) + 1;
  return middle < 11 ? 0 : middle < 15 ? 1 : middle < 17 ? 2 : 3;
}
const PARTS: { height: number; name: [string, string] }[] = [{ height: 20, name: ["Morning", "सुबह"] }, { height: 6, name: ["Midday", "दोपहर"] }, { height: 18, name: ["Late afternoon", "दिन ढले"] }, { height: 32, name: ["Evening", "शाम"] }];

export default function Easy({ lang: siteLang, user, onUser, onLang }: { lang: Lang; user: User | null; onUser: (u: User | null) => void; onLang: (l: Lang) => void }) {
  const [picked, setPicked] = useState(() => localStorage.getItem("lang") !== null); // nobody chose a language yet: start in Hindi
  const extra = useTongue();
  const lang: Lang = picked || extra ? siteLang : "hi", hi = lang === "hi", i = hi ? 1 : 0;
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const see = DOORS.find((d) => d === params.get("see")) ?? null, pick = params.get("pick");
  const now = useNow();
  const [place, setPlace] = useState<Place>(chosenPlace);
  const [hours, setHours] = useState<Hour[]>([]);
  const [days, setDays] = useState<Day[] | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [talking, setTalking] = useState(false);
  const [waiting, setWaiting] = useState(false); // the browser wants a tap before any sound
  const [at, setAt] = useState(-1); // the line being said, to light up its picture
  const [answer, setAnswer] = useState("");
  const [choosing, setChoosing] = useState(false); // the place search is open
  const last = useRef<Key[]>(["hello"]);

  const pm = hours[0]?.pm25 ?? now.pm, tier = pm === null ? 1 : bandOf(pm).tier, best = bestPart(hours);
  const say = useCallback((keys: Key[]) => {
    last.current = keys;
    setTalking(true);
    tell(keys, lang, { onLine: setAt, onEnd: () => { setTalking(false); setAt(-1); }, onBlocked: () => setWaiting(true) });
  }, [lang]);
  const airWords = useCallback((): Key[] => (pm === null ? ["noair"] : [`air${tier}` as Key, ...(tier > 1 && best !== null ? [`best${best}` as Key] : [])]), [pm, tier, best]);

  useEffect(() => { keepEasy(true); return hush; }, []);
  useEffect(() => { let live = true; fetchHours([place]).then(([h]) => live && setHours(h)).catch(() => undefined); return () => { live = false; }; }, [place]);
  useEffect(() => { if (see === "ours") api.stats().then(setStats).catch(() => undefined); }, [see]);
  useEffect(() => {
    if (see !== "sky") return;
    let live = true;
    fetchWeek(place).then((w) => { if (!live) return; setDays(w.days.slice(0, 5)); say(["sky", "day0", `w_${skyOf(w.days[0])}`, "day1", `w_${skyOf(w.days[1])}`]); }).catch(() => live && say(["nosky"]));
    return () => { live = false; };
  }, [see, place, say]);
  // Each page says what it is when it opens. Send and the weather speak for themselves.
  useEffect(() => {
    setAnswer("");
    window.scrollTo(0, 0);
    if (see === "help" && pick) say(helpKeys(pick as HelpKind));
    else if (see === "ours") say([stats?.actions.approved ? "ours" : "bare"]);
    else if (see === "change") say(["change", `${(pick as Story) ?? "straw"}0`]);
    else if (see === "sky" || pick) return;
    else say([see ?? "hello"]);
  }, [see, lang]); // eslint-disable-line react-hooks/exhaustive-deps -- a new pick on the same page speaks when it is tapped

  const helpKeys = (kind: HelpKind): Key[] => STEPS[kind] ? [`help-${kind}-0`, ...STEPS[kind].steps.map((_, n): Key => `help-${kind}-${n + 1}`)] : ["help"];
  const go = (next: See | null, what?: string) => {
    setParams({ ...(next && { see: next }), ...(what && { pick: what }) });
    if (next === see && next === "help" && what) say(helpKeys(what as HelpKind));
  };
  const back = () => (pick && see !== "change" ? go(see) : go(null));
  useEffect(() => { if ((see === "report" || see === "good" || see === "help") && !pick) say([see]); }, [pick]); // eslint-disable-line react-hooks/exhaustive-deps -- back to the choice

  /** What someone said aloud: open the right page, or ask Bio Mantra and read the answer out. */
  const heard = async (words: string) => {
    const asked = understand(words);
    if (/पौधा|पेड़ लगा|sapling|plant/i.test(words)) { go("good", "sapling"); return; }
    if (/मदद|बचाओ|help/i.test(words)) { go("help"); return; }
    if (asked.type === "page") {
      const to = new URL(asked.to, location.origin), q = to.searchParams;
      if (to.pathname === "/act") { go("report", q.get("kind") ?? undefined); return; }
      if (to.pathname === "/help") { go("help", q.get("what") ?? "breath"); return; }
      if (to.pathname === "/week") { go("sky"); return; }
    }
    if (asked.type === "outing") { go(null); say(airWords()); return; }
    try {
      const { answer: text } = await api.ask(lang, words, null, []);
      setAnswer(text);
      setTalking(true);
      speak(text, lang, () => setTalking(false));
    } catch { say(["unheard"]); }
  };
  const ear = useEar(lang, () => undefined, (words) => void heard(words));
  useEffect(() => { if (ear.problem) say(["unheard"]); }, [ear.problem]); // eslint-disable-line react-hooks/exhaustive-deps
  const listen = () => { hush(); setAnswer(""); ear.listen(); };

  const leave = () => { hush(); keepEasy(false); navigate("/"); };
  const deed = (see === "report" ? PROBLEMS : DEEDS).find((d) => d.name === pick);
  const sign = user && mySign();
  const heading = see ? (pick && pick in NAMES ? NAMES[pick as keyof typeof NAMES] : see === "help" && pick ? STEPS[pick as HelpKind]?.name : null) ?? NAMES[see] : null;

  const Tile = ({ name, onClick, on }: { name: PictureName & keyof typeof NAMES; onClick: () => void; on?: boolean }) => (
    <button className={`tile t-${name}`} data-on={on || undefined} onClick={onClick}><Picture name={name} /><span>{NAMES[name][i]}</span></button>
  );

  return (
    <div className={see ? "easy" : "easy front"} lang={extra ?? lang}>
      <div className="easytop">
        {see ? <button className="round back" onClick={back} aria-label={hi ? "वापस" : "Back"}><BackIcon /></button>
          : <button className="round pin" onClick={() => setChoosing(!choosing)} aria-expanded={choosing} aria-label={`${placeLabel(place, hi)}: ${hi ? "जगह बदलें" : "change place"}`}><PlaceIcon /><span>{placeLabel(place, hi)}</span></button>}
        {see && <h1>{heading?.[i]}</h1>}
        {sign && <i className={`mysign tile t-${sign}`} role="img" aria-label={NAMES[sign][i]}><Picture name={sign} /></i>}
        <Languages lang={lang} onLang={(l) => { setPicked(true); onLang(l); }} />
        <button className="full" onClick={leave}>{hi ? "पूरी साइट" : "Full site"}</button>
      </div>

      {!see && (
        <>
          <View photo="tree" pm={pm ?? 40} hour={now.hour} lang={lang} title={pm === null ? (hi ? "हवा देखी जा रही है…" : "Checking the air…") : AIR[tier - 1][i]} className="easyview">
            {pm !== null && <button className={`plate tier${tier}`} onClick={() => say(airWords())} aria-label={hi ? "अभी की हवा सुनें" : "Hear about the air now"}><i>{tier === 1 ? <CheckIcon /> : tier === 2 ? <SoundIcon /> : tier === 3 ? <MaskIcon /> : <HomeIcon />}</i><b>{pm.toFixed(0)}</b><span>PM2.5</span></button>}
          </View>
          {choosing && <div className="wrap where"><PlacePicker lang={lang} place={place} onPlace={(p) => { setPlace(p); setChoosing(false); if (p.name === "Where I am") say(["here"]); }} /></div>}
          <div className="wrap">
            {best !== null && (
              <button className="parts" onClick={() => say([`best${best}` as Key])} aria-label={`${hi ? "बाहर जाने का अच्छा समय:" : "Good time to go out:"} ${PARTS[best].name[i]}`}>
                {PARTS.map((p, k) => <span key={k} className={k === best ? "on" : undefined}><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M2 40h44" /><path className="path" d="M4 40C10 2 38 2 44 40" />{k === 3 ? <path className="ball" d="M28 16a10 10 0 1 0 8 14 9 9 0 0 1-8-14z" /> : <circle className="ball" cx={[12, 24, 37][k]} cy={p.height} r="8" />}</svg></span>)}
              </button>
            )}
            <div className="tiles">{DOORS.map((d) => <Tile key={d} name={d} onClick={() => go(d)} />)}</div>
          </div>
        </>
      )}

      {see && <div className="wrap" key={`${see}${see === "change" ? "" : pick}`}>
        {(see === "report" || see === "good") && !deed && <div className="tiles">{(see === "report" ? PROBLEMS : DEEDS).map((d) => <Tile key={d.name} name={d.name as keyof typeof NAMES & PictureName} onClick={() => go(see, d.name)} />)}</div>}
        {deed && <Send lang={lang} deed={deed} user={user} onUser={onUser} onTell={say} onDone={() => go("ours")} />}
        {see === "change" && <><Change lang={lang} story={(pick as Story) in { straw: 1, rain: 1, shade: 1 } ? pick as Story : "straw"} onStory={(s) => setParams({ see, pick: s }, { replace: true })} onTell={say} />
          <button className="tile t-good wide" onClick={() => go("good")} aria-label={NAMES.good[i]}><Picture name="good" /><span>{NAMES.good[i]}</span></button></>}
        {see === "ours" && <><div className="grove"><Tree counts={stats?.approved_by_type ?? {}} lang={lang} /><b>{stats?.actions.approved ?? ""}</b></div>
          <button className="tile t-good wide" onClick={() => go("good")} aria-label={NAMES.good[i]}><Picture name="good" /><span>{NAMES.good[i]}</span></button></>}
        {see === "sky" && <div className="days">
          {!days && [0, 1, 2, 3, 4].map((n) => <div key={n} className="skel card" />)}
          {days?.map((d, n) => { const sky = skyOf(d); return (
            <button key={d.date} className={`tile t-${sky}`} data-on={at === 1 + n * 2 || at === 2 + n * 2 || undefined} onClick={() => say([`day${n}` as Key, `w_${sky}`])}><Picture name={sky === "drizzle" ? "wet" : sky} /><b>{dayName(d.date, lang)}</b>{d.feels !== null && <b>{d.feels.toFixed(0)}°</b>}</button>); })}
        </div>}
        {see === "help" && !pick && <><a className="call" href="tel:112" aria-label={hi ? "112 पर फ़ोन करें" : "Call 112"}><PhoneIcon /><b>112</b></a>
          <div className="tiles">{HELPS.map((k) => <button key={k} className={`tile t-${k}`} onClick={() => go("help", k)}><Picture name={k} /><span>{STEPS[k].name[i]}</span></button>)}</div></>}
        {see === "help" && pick && STEPS[pick as HelpKind] && <>
          <a className="call" href={`tel:${CALL[pick as HelpKind] ?? "112"}`} aria-label={hi ? "फ़ोन करें" : "Call"}><PhoneIcon /><b>{CALL[pick as HelpKind] ?? "112"}</b></a>
          <div className={`tile show t-${pick}`}><Picture name={pick as PictureName} /></div>
          <ol className="aid">{helpKeys(pick as HelpKind).map((k, n) => <li key={k}><button data-on={at === n && talking || undefined} onClick={() => say([k])}><i>{n ? n : <PhoneIcon />}</i><span>{wordsOf(k)[i]}</span></button></li>)}</ol>
          <p className="small">{hi ? "सामान्य प्राथमिक जानकारी, डॉक्टर की सलाह की जगह नहीं।" : "General first steps, not medical advice."}</p></>}
      </div>}

      {answer && <p className="spokenanswer" role="status">{answer}</p>}
      <nav className="easybar" aria-label={hi ? "आवाज़" : "Voice"}>
        <button className="round" onClick={() => go(null)} aria-label={hi ? "पहला पेज" : "Home"} disabled={!see}><HomeIcon /></button>
        <button className={talking ? "speaker on" : "speaker"} onClick={() => (talking ? hush() : say(last.current))} aria-label={talking ? (hi ? "रोकें" : "Stop") : hi ? "फिर से सुनें" : "Hear it again"}><SoundIcon /></button>
        {canHear ? <button className={ear.state === "off" ? "round mic" : "round mic on"} onClick={listen} aria-pressed={ear.state !== "off"} aria-label={hi ? "बोलकर बताएँ" : "Speak"}><MicIcon /></button> : <span className="round" />}
      </nav>

      {waiting && <button className="start" autoFocus onClick={() => { setWaiting(false); say(last.current); }} aria-label={hi ? "आवाज़ शुरू करें" : "Start the voice"}><i><SoundIcon /></i><b>{hi ? "सुनने के लिए छुएँ" : "Tap to listen"}</b></button>}
    </div>
  );
}
