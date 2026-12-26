// Reports: every checked dumping report, how far it has come, its photo, and the same spots on a map.
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { dateTime, dayMonth } from "../air";
import { api, openDataUrl, uploadUrl, type Hotspot, type Lang } from "../api";
import { t } from "../i18n";
import Stage from "../components/Stage";
import { STEPS, StepBar, placeName, stepNote, stepOf, stepText } from "../components/ReportSteps";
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

/** Plain-text complaint for a spot, ready to forward to the municipal body or the Swachhata app. */
function reportText(h: Hotspot): string {
  return [
    `Dumped waste reported on Bio Mantra (#${h.id}). The photo, time and place were checked.`,
    `Reported: ${dateTime(h.created_at, "en")}.`,
    h.place ? `Place: ${h.place}` : "",
    h.seen ? `${h.seen + 1} people have reported it.` : "",
    `Location: https://www.openstreetmap.org/?mlat=${h.lat}&mlon=${h.lon}#map=18/${h.lat}/${h.lon}`,
    h.photo_url ? `Photo: ${uploadUrl(h.photo_url)}` : "",
    "Please arrange a clean-up. Burning waste here makes the air worse for everyone nearby.",
  ].filter(Boolean).join("\n");
}

/** One report: photo, the five steps, and how to pass it on. */
function Detail({ spot, lang }: { spot: Hotspot; lang: Lang }) {
  const hi = lang === "hi" ? 1 : 0;
  const toast = useToast();
  const done = stepOf(spot);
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
      {spot.photo_url && spot.proof_url ? <BeforeAfter key={spot.id} before={spot.photo_url} after={spot.proof_url} lang={lang} />
        : spot.photo_url && <img className="photo" src={uploadUrl(spot.photo_url)} alt={hi ? "रिपोर्ट की फ़ोटो" : "Photo sent with the report"} />}
      <Together spot={spot} lang={lang} />
      <ol className="steps">
        {STEPS.map((s, i) => (
          <li key={s[0]} className={i < done ? "y" : ""}><strong>{s[hi]}</strong>{i < done ? stepNote(spot, i + 1, lang) : hi ? "बाकी है" : "Waiting"}</li>
        ))}
      </ol>
      <div className="row">
        {spot.open && <Link className="btn" to={`/act?report=${spot.id}`}>{hi ? "सफ़ाई की फ़ोटो भेजें" : "It's clean now, send proof"}</Link>}
        {spot.open && <button className="plain" onClick={() => void share()}>{hi ? "नगर निगम को भेजें" : "Send to the city office"}</button>}
        <a className="plain" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${spot.lat}&mlon=${spot.lon}#map=18/${spot.lat}/${spot.lon}`}>{hi ? "जगह खोलें" : "Open the location"}</a>
      </div>
    </>
  );
}

export default function Reports({ lang, startOnMap = false }: { lang: Lang; startOnMap?: boolean }) {
  const [spots, setSpots] = useState<Hotspot[] | null>(null);
  const [error, setError] = useState("");
  const [onMap, setOnMap] = useState(startOnMap);
  const [params, setParams] = useSearchParams();
  const hi = lang === "hi";

  const { fresh } = useMarks();
  const [order, setOrder] = useState<Order>("new");
  const [me, setMe] = useState<Point | null>(null);
  const [step, setStep] = useState(0); // the example shown while there are no reports
  const toast = useToast();

  /** Nearest first needs to know where the person is. */
  const sortBy = async (next: Order) => {
    if (next === "near" && !me) {
      try { setMe(await whereAmI()); } catch { toast(hi ? "कृपया स्थान की अनुमति दें।" : "Please allow location access, then try again.", "bad"); return; }
    }
    setOrder(next);
  };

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
  const sorted = useMemo(() => (spots ?? []).map(fresh).sort((a, b) => Number(b.open) - Number(a.open)
    || (order === "most" ? b.seen - a.seen : order === "near" && me ? metres(me, a) - metres(me, b) : 0) || b.id - a.id), [spots, fresh, order, me]);
  const asked = sorted.find((s) => s.id === Number(params.get("id")));
  const picked = asked ?? sorted[0]; // laptops always show one; phones only after a tap
  const dust = useMemo(() => (empty ? [0, 1, 2, 5].map((id) => ({ id, waiting: [1.05, 1.05, 0.95, 0.8, 0.5, 0][step] }))
    : sorted.filter((s) => s.open).map((s) => ({ id: s.id, waiting: 1.05 - stepOf(s) * 0.07 }))), [sorted, empty, step]);
  const pick = (id: number | null) => setParams(id === null ? {} : { id: String(id) }, { replace: true, preventScrollReset: true });

  const clean = sorted.filter((s) => !s.open).length;
  const title = !spots ? (hi ? "रिपोर्टें" : "Reports")
    : spots.length ? (hi ? `${spots.length} में से ${clean} जगहें साफ़` : `${clean} of ${spots.length} spots are clean`)
      : (hi ? "अभी कोई रिपोर्ट नहीं" : "No reports yet");

  return (
    <>
      <Stage bad={0} spots={dust} deep title={title} className="reports">
        <p className="lead">{error || (!spots ? t(lang, "loading")
          : spots.length ? (hi ? "जो जगहें बाकी हैं उन पर धूल रहती है। सफ़ाई होते ही बैठ जाती है।" : "Dust still hangs over the spots that are waiting. It settles as each one is cleaned.")
            : (hi ? "कैंपस पर कचरा दिखे तो एक फ़ोटो भेजें। वह सफ़ाई होने तक यहाँ दिखेगी।" : "If you see dumped waste on campus, send one photo. You can follow it here until it is cleaned."))}</p>
        <div className="row">
          <Link className="btn" to="/act">{hi ? "रिपोर्ट करें" : "Report a problem"}</Link>
          {error && <button className="plain" onClick={load}>{t(lang, "retry")}</button>}
        </div>
      </Stage>
      <div className="wrap">
        {empty && <Example step={step} onStep={(n) => { playing.current = false; setStep(n); }} lang={lang} />}
        <div className="spread views">
          <div className="tabs" role="group" aria-label={hi ? "दृश्य" : "View"}>
            <button aria-pressed={!onMap} onClick={() => setOnMap(false)}>{hi ? "सूची" : "List"}</button>
            <button aria-pressed={onMap} onClick={() => setOnMap(true)}>{hi ? "नक्शा" : "Map"}</button>
          </div>
          {sorted.length > 1 && <label>{hi ? "क्रम" : "Order"}
            <select value={order} onChange={(e) => void sortBy(e.target.value as Order)}>
              <option value="new">{hi ? "सबसे नई" : "Newest"}</option><option value="most">{hi ? "सबसे ज़्यादा लोगों ने बताई" : "Most reported"}</option><option value="near">{hi ? "सबसे पास" : "Nearest to me"}</option>
            </select></label>}
        </div>
        <div className={picked ? "board" : ""}>
          {onMap ? (
            <Suspense fallback={<div className="mapbox skel" />}><SpotMap spots={sorted} picked={asked} me={me} lang={lang} onPick={pick} /></Suspense>
          ) : !empty && (
            <ul className="rows reportrows">
              {sorted.map((s) => (
                <li key={s.id}><button aria-pressed={s.id === picked?.id} onClick={() => pick(s.id)}>
                  <strong>{placeName(s, lang)}</strong><span className={s.open ? "bad" : "good"}>{stepText(s, lang)}</span>
                  <small>{[me && distance(metres(me, s), hi), dayMonth(s.created_at, lang), seenText(s, hi), s.drive && (hi ? `सफ़ाई का दिन ${dayMonth(s.drive.starts_at, lang)}` : `clean-up day ${dayMonth(s.drive.starts_at, lang)}`)].filter(Boolean).join(", ")}<StepBar done={stepOf(s)} /></small></button></li>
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
        <p className="note end">{hi ? "खुला डेटा (CC BY 4.0):" : "Open data (CC BY 4.0):"} <a href={openDataUrl("hotspots.geojson")}>GeoJSON</a>, <a href={openDataUrl("hotspots.csv")}>CSV</a></p>
      </div>
    </>
  );
}
