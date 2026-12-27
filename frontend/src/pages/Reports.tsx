// Reports: every checked report of waste, smoke, bad water, blocked drains or cut trees, how far it has come, its photo, and the same spots on a map.
import Tabs from "../components/Tabs";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { dateTime, dayMonth } from "../air";
import { api, openDataUrl, uploadUrl, type Hotspot, type Lang, type ReportKind } from "../api";
import { t } from "../i18n";
import View from "../components/View";
import { STEPS, StepBar, kindName, placeName, stepNote, stepOf, stepText } from "../components/ReportSteps";
import BeforeAfter from "../components/BeforeAfter";
import Example from "../components/Example";
import Together, { seenText } from "../components/Together";
import { useToast } from "../components/Toast";
import { reducedMotion } from "../components/hooks";
import { CloseIcon } from "../icons";
import { useMarks } from "../marks";
import { distance, metres, whereAmI, type Point } from "../near";

const SpotMap = lazy(() => import("../components/SpotMap")); // the map library is large, so it loads only when opened

type Order = "new" | "most" | "near";
const SHOWS: { key: string; name: [string, string]; has: (s: Hotspot) => boolean }[] = [
  { key: "all", name: ["All", "सभी"], has: () => true }, { key: "open", name: ["Open", "बाकी"], has: (s) => s.open }, { key: "clean", name: ["Solved", "हल हुई"], has: (s) => !s.open },
];

const REPORT_WORDS: Record<ReportKind, [string, string]> = {
  waste: ["Dumped waste", "Please arrange a clean-up. Burning waste here would make the air worse for everyone nearby."],
  smoke: ["Burning waste or smoke", "Please put it out safely, remove the waste and stop it being burned here again."],
  drain: ["Blocked drain or standing water", "Please clear the drain and remove the standing water. It floods the road and lets mosquitoes breed."],
  tree: ["Trees cut or damaged", "Please check whether this cutting has permission, stop it if it does not, and tell us what will be planted instead."],
  water: ["Dirty tap water, a leak or sewage", "Please test the water, repair the pipe or drain, and tell people here when the water is safe to drink."],
};

/** Plain-text complaint for a spot, ready to forward to the municipal body or the Swachhata app. */
function reportText(h: Hotspot): string {
  const [what, ask] = REPORT_WORDS[h.kind ?? "waste"];
  return [
    `${what} reported on Bio Mantra (#${h.id}). The photo, time and place were checked.`,
    `Reported: ${dateTime(h.created_at, "en")}.`,
    h.place ? `Place: ${h.place}` : "",
    h.seen ? `${h.seen + 1} people have reported it.` : "",
    `Location: https://www.openstreetmap.org/?mlat=${h.lat}&mlon=${h.lon}#map=18/${h.lat}/${h.lon}`,
    h.photo_url ? `Photo: ${uploadUrl(h.photo_url)}` : "",
    ask,
  ].filter(Boolean).join("\n");
}

/** One report: photo, the five steps, and how to pass it on. */
function Detail({ spot, lang }: { spot: Hotspot; lang: Lang }) {
  const hi = lang === "hi" ? 1 : 0;
  const toast = useToast();
  const done = stepOf(spot), waste = (spot.kind ?? "waste") === "waste";
  const share = async () => {
    const text = reportText(spot);
    try {
      if (navigator.share) await navigator.share({ title: placeName(spot, lang), text });
      else { await navigator.clipboard.writeText(text); toast(hi ? "रिपोर्ट कॉपी हुई" : "Report copied"); }
    } catch { /* the person closed the share sheet */ }
  };
  return (
    <>
      <h2>{placeName(spot, lang)}</h2>
      <p className="note">{kindName(spot, lang)}</p>
      {spot.open && spot.kind === "water" && <p className="urgentnote">{hi ? "यहाँ का पानी उबालकर ही पिएँ।" : "Boil the water here before you drink it."} <Link to="/help?what=water">{hi ? "क्या करें" : "What to do"}</Link></p>}
      {spot.photo_url && spot.proof_url ? <BeforeAfter key={spot.id} before={spot.photo_url} after={spot.proof_url} lang={lang} />
        : spot.photo_url && <img className="photo" src={uploadUrl(spot.photo_url)} alt={hi ? "रिपोर्ट की फ़ोटो" : "Photo sent with the report"} />}
      <Together spot={spot} lang={lang} />
      <ol className="steps">
        {STEPS.map((s, i) => (
          <li key={s[0]} className={i < done ? "y" : ""}><strong>{s[hi]}</strong>{i < done ? stepNote(spot, i + 1, lang) : hi ? "बाकी है" : "Waiting"}</li>
        ))}
      </ol>
      <div className="row">
        {spot.open && <Link className={waste ? "btn" : "btn quiet"} to={`/act?report=${spot.id}`}>{waste ? (hi ? "सफ़ाई की फ़ोटो भेजें" : "It's clean now, send proof") : hi ? "ठीक होने की फ़ोटो भेजें" : "It's solved, send proof"}</Link>}
        {spot.open && <button className={waste ? "plain" : "btn"} onClick={() => void share()}>{hi ? "नगर निगम को भेजें" : "Send to the city office"}</button>}
        <a className="plain" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${spot.lat}&mlon=${spot.lon}#map=18/${spot.lat}/${spot.lon}`}>{hi ? "जगह खोलें" : "Open the location"}</a>
      </div>
    </>
  );
}

export default function Reports({ lang, startOnMap = false }: { lang: Lang; startOnMap?: boolean }) {
  const [spots, setSpots] = useState<Hotspot[] | null>(null);
  const [error, setError] = useState("");
  const [params, setParams] = useSearchParams();
  // View, filter, order and open report are in the address, so a link or Back shows the same thing.
  const put = (key: string, value: string | null) => setParams((old) => {
    const next = new URLSearchParams(old);
    if (value === null) next.delete(key); else next.set(key, value);
    return next;
  }, { replace: true, preventScrollReset: true });
  const onMap = params.has("view") ? params.get("view") === "map" : startOnMap;
  const setOnMap = (on: boolean) => put("view", on === startOnMap ? null : on ? "map" : "list");
  const show = SHOWS.find((s) => s.key === params.get("show")) ?? SHOWS[0];
  const hi = lang === "hi";

  const { fresh } = useMarks();
  const order: Order = (["most", "near"] as const).find((o) => o === params.get("order")) ?? "new";
  const [me, setMe] = useState<Point | null>(null);
  const [step, setStep] = useState(0); // the example shown while there are no reports
  const toast = useToast();

  /** Nearest first needs to know where the person is. */
  const sortBy = async (next: Order) => {
    if (next === "near" && !me) {
      try { setMe(await whereAmI()); } catch { toast(hi ? "कृपया स्थान की अनुमति दें।" : "Please allow location access, then try again.", "bad"); return; }
    }
    put("order", next === "new" ? null : next);
  };
  useEffect(() => { if (order === "near") void sortBy("near"); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const load = () => { setError(""); api.hotspots().then(setSpots).catch((e: Error) => setError(e.message)); };
  useEffect(load, []);

  // The example goes through its steps by itself until someone taps one.
  const empty = spots?.length === 0;
  const playing = useRef(true);
  useEffect(() => {
    if (!empty) return;
    if (reducedMotion()) { setStep(5); return; }
    setStep(1);
    const id = setInterval(() => { if (playing.current) setStep((n) => (n % 5) + 1); }, 2600);
    return () => clearInterval(id);
  }, [empty]);

  // Waiting reports first, then in the chosen order.
  const all = useMemo(() => (spots ?? []).map(fresh).sort((a, b) => Number(b.open) - Number(a.open)
    || (order === "most" ? b.seen - a.seen : order === "near" && me ? metres(me, a) - metres(me, b) : 0) || b.id - a.id), [spots, fresh, order, me]);
  const sorted = all.filter(show.has);
  const asked = all.find((s) => s.id === Number(params.get("id")));
  const picked = asked ?? sorted[0]; // laptops always show one; phones only after a tap
  // Smoke in the picture: as much as there is left to clean, or the step the example has reached.
  const smoke = empty ? [260, 250, 200, 150, 90, 12][step] : spots ? 12 + 230 * (all.reduce((sum, r) => sum + (5 - stepOf(r)) / 3, 0) / Math.max(1, all.length)) : 200;
  const pick = (id: number | null) => put("id", id === null ? null : String(id));

  const clean = all.filter((s) => !s.open).length;
  const title = !spots ? (hi ? "रिपोर्टें" : "Reports")
    : spots.length ? (hi ? `${spots.length} में से ${clean} समस्याएँ हल` : `${clean} of ${spots.length} problems solved`)
      : (hi ? "अभी कोई रिपोर्ट नहीं" : "No reports yet");

  return (
    <>
      <View photo="smoke" pm={smoke} hour={13} lang={lang} title={title} className="reports">
        <p className="lead">{error || (!spots ? t(lang, "loading")
          : spots.length ? (hi ? "जितना काम बाकी है, तस्वीर में उतना धुआँ है। समस्या हल होते ही छँट जाता है।" : "The smoke in the picture is the work still to do. It clears as each problem is solved.")
            : (hi ? "कैंपस पर धुआँ, कचरा, गंदा पानी, बंद नाली या कटते पेड़ दिखें तो एक फ़ोटो भेजें। वह ठीक होने तक यहाँ दिखेगी।" : "If you see smoke, dumped waste, bad water, a blocked drain or trees being cut on campus, send one photo. You can follow it here until it is solved."))}</p>
        <div className="row">
          <Link className="btn" to="/act">{hi ? "रिपोर्ट करें" : "Report a problem"}</Link>
          {error && <button className="plain" onClick={load}>{t(lang, "retry")}</button>}
        </div>
      </View>
      <div className="wrap">
        {empty && <Example step={step} onStep={(n) => { playing.current = false; setStep(n); }} lang={lang} />}
        <div className="spread views">
          <Tabs label={hi ? "दृश्य" : "View"}>
            <button aria-pressed={!onMap} onClick={() => setOnMap(false)}>{hi ? "सूची" : "List"}</button>
            <button aria-pressed={onMap} onClick={() => setOnMap(true)}>{hi ? "नक्शा" : "Map"}</button>
          </Tabs>
          {all.length > 1 && <div className="chips" role="group" aria-label={hi ? "कौन सी" : "Show"}>
            {SHOWS.map((s) => <button key={s.key} aria-pressed={s === show} onClick={() => put("show", s === SHOWS[0] ? null : s.key)}>{s.name[hi ? 1 : 0]}</button>)}
          </div>}
          {all.length > 1 && <label>{hi ? "क्रम" : "Order"}
            <select value={order} onChange={(e) => void sortBy(e.target.value as Order)}>
              <option value="new">{hi ? "सबसे नई" : "Newest"}</option><option value="most">{hi ? "सबसे ज़्यादा लोगों ने बताई" : "Most reported"}</option><option value="near">{hi ? "सबसे पास" : "Nearest to me"}</option>
            </select></label>}
        </div>
        <div className={picked ? "board" : ""}>
          {onMap ? (
            <Suspense fallback={<div className="mapbox skel" />}><SpotMap spots={sorted} picked={asked} me={me} lang={lang} onPick={pick} /></Suspense>
          ) : !empty && (
            <ul className="rows reportrows">
              {spots && !sorted.length && <li><p className="blank">{hi ? "इस सूची में अभी कुछ नहीं है।" : "Nothing in this list right now."}</p></li>}
              {!spots && !error && [0, 1, 2].map((n) => <li key={n} className="skel tall" aria-hidden="true" />)}
              {sorted.map((s) => (
                <li key={s.id}><button aria-pressed={s.id === picked?.id} onClick={() => pick(s.id)}>
                  <strong>{placeName(s, lang)}</strong><span className={s.open ? "bad" : "good"}>{stepText(s, lang)}</span>
                  <small>{[kindName(s, lang), me && distance(metres(me, s), hi), dayMonth(s.created_at, lang), seenText(s, hi), s.drive && (hi ? `सफ़ाई का दिन ${dayMonth(s.drive.starts_at, lang)}` : `clean-up day ${dayMonth(s.drive.starts_at, lang)}`)].filter(Boolean).join(", ")}<StepBar done={stepOf(s)} /></small></button></li>
              ))}
            </ul>
          )}
          {picked && (
            <aside className={asked ? "detail open" : "detail"} aria-live="polite">
              <button className="close" onClick={() => pick(null)} aria-label={hi ? "बंद करें" : "Close"}><CloseIcon /></button>
              <Detail spot={picked} lang={lang} />
            </aside>
          )}
        </div>
        <details className="end"><summary>{hi ? "डेटा डाउनलोड करें" : "Download the data"}</summary><p className="note">{hi ? "खुला डेटा (CC BY 4.0):" : "Open data (CC BY 4.0):"} <a href={openDataUrl("hotspots.geojson")}>GeoJSON</a>, <a href={openDataUrl("hotspots.csv")}>CSV</a></p></details>
      </div>
    </>
  );
}
