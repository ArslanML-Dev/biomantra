// Reports: every checked dumping report, how far it has come, its photo, and the same spots on a map.
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { dateTime, dayMonth } from "../air";
import { api, openDataUrl, uploadUrl, type Hotspot, type Lang } from "../api";
import { t } from "../i18n";
import Stage from "../components/Stage";
import { STEPS, StepBar, placeName, stepNote, stepOf, stepText } from "../components/ReportSteps";
import { useToast } from "../components/Toast";
import { CloseIcon } from "../icons";

const SpotMap = lazy(() => import("../components/SpotMap")); // the map library is large, so it loads only when opened

/** Plain-text complaint for a spot, ready to forward to the municipal body or the Swachhata app. */
function reportText(h: Hotspot): string {
  return [
    `Dumped waste reported on Bio Mantra (#${h.id}). The photo, time and place were checked.`,
    `Reported: ${dateTime(h.created_at, "en")}.`,
    h.place ? `Place: ${h.place}` : "",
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
      <div className={spot.proof_url ? "pair" : undefined}>
        {spot.photo_url && <figure><img className="photo" src={uploadUrl(spot.photo_url)} alt={hi ? "रिपोर्ट की फ़ोटो" : "Photo sent with the report"} />{spot.proof_url && <figcaption>{hi ? "पहले" : "Before"}</figcaption>}</figure>}
        {spot.proof_url && <figure><img className="photo" src={uploadUrl(spot.proof_url)} alt={hi ? "सफ़ाई के बाद की फ़ोटो" : "Photo after the clean-up"} /><figcaption>{hi ? "बाद में" : "After"}</figcaption></figure>}
      </div>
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

  const load = () => { setError(""); api.hotspots().then(setSpots).catch((e: Error) => setError(e.message)); };
  useEffect(load, []);

  // Waiting reports first, newest at the top of each group.
  const sorted = useMemo(() => [...(spots ?? [])].sort((a, b) => Number(b.open) - Number(a.open) || b.id - a.id), [spots]);
  const asked = sorted.find((s) => s.id === Number(params.get("id")));
  const picked = asked ?? sorted[0]; // laptops always show one; phones only after a tap
  const dust = useMemo(() => sorted.filter((s) => s.open).map((s) => ({ id: s.id, waiting: 1.05 - stepOf(s) * 0.07 })), [sorted]);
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
        <div className="tabs" role="group" aria-label={hi ? "दृश्य" : "View"}>
          <button aria-pressed={!onMap} onClick={() => setOnMap(false)}>{hi ? "सूची" : "List"}</button>
          <button aria-pressed={onMap} onClick={() => setOnMap(true)}>{hi ? "नक्शा" : "Map"}</button>
        </div>
        <div className={picked ? "board" : ""}>
          {onMap ? (
            <Suspense fallback={<div className="mapbox skel" />}><SpotMap spots={sorted} lang={lang} onPick={pick} /></Suspense>
          ) : (
            <ul className="rows reportrows">
              {sorted.map((s) => (
                <li key={s.id}><button aria-pressed={s.id === picked?.id} onClick={() => pick(s.id)}>
                  <strong>{placeName(s, lang)}</strong><span className={s.open ? "bad" : "good"}>{stepText(s, lang)}</span>
                  <small>{dayMonth(s.created_at, lang)}<StepBar done={stepOf(s)} /></small></button></li>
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
