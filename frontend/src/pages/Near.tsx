// Near me: hospitals, chemists, parks and indoor places from OpenStreetMap, nearest first, with a call button and directions.
import Tabs from "../components/Tabs";
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import type { Lang } from "../api";
import SpotPicker from "../components/SpotPicker";
import { t } from "../i18n";
import { PhoneIcon } from "../icons";
import { distance, metres } from "../near";
import { chosenPlace, type Place } from "../places";
import { mapsLink } from "../routes";

const NearMap = lazy(() => import("../components/NearMap"));
export type Thing = { name: string; hi?: string; en?: string; lat: number; lon: number; phone?: string; open?: string; emergency?: boolean };
type What = "hospital" | "chemist" | "park" | "indoor";
const KINDS: Record<What, { name: [string, string]; note: [string, string]; search: string }> = {
  hospital: { name: ["Hospitals", "अस्पताल"], note: ["In an emergency call 112 first.", "आपात स्थिति में पहले 112 पर फ़ोन करें।"], search: "hospital" },
  chemist: { name: ["Chemists", "दवा की दुकान"], note: ["For inhalers and N95 masks. Call ahead to check they have it.", "इनहेलर और N95 के लिए। पहले फ़ोन करके पूछ लें।"], search: "pharmacy" },
  park: { name: ["Parks", "पार्क"], note: ["Check the cleanest hours before you go.", "जाने से पहले साफ़ समय देख लें।"], search: "park" },
  indoor: { name: ["Play indoors", "अंदर खेलें"], note: ["Gyms and sports centres for the days the air is bad.", "ख़राब हवा वाले दिनों के लिए जिम और खेल केंद्र।"], search: "sports centre" },
};
/** The phone app has no server of its own, so it asks the website. */
const BASE = Capacitor.isNativePlatform() ? "https://biomantra.vercel.app" : "";

export default function Near({ lang }: { lang: Lang }) {
  const hi = lang === "hi", i = hi ? 1 : 0;
  const [params, setParams] = useSearchParams();
  const asked = params.get("what") as What | null;
  const what: What = asked && asked in KINDS ? asked : "hospital";
  const [me, setMe] = useState<Place>(chosenPlace);
  const [found, setFound] = useState<Thing[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let live = true;
    setFound(null); setFailed(false);
    fetch(`${BASE}/api/near?what=${what}&lat=${me.lat.toFixed(3)}&lon=${me.lon.toFixed(3)}`, { signal: AbortSignal.timeout(28000) })
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((all: Thing[]) => live && setFound(all)).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [what, me, tries]);

  const near = useMemo(() => (found ?? []).map((x) => ({ ...x, far: metres(me, x) })).sort((a, b) => a.far - b.far)
    .filter((x, n, all) => all.findIndex((y) => y.name === x.name && Math.abs(y.far - x.far) < 60) === n).slice(0, 20), [found, me]);
  const name = (x: Thing) => (hi ? x.hi : x.en) ?? x.name;
  const elsewhere = `https://www.google.com/maps/search/${encodeURIComponent(KINDS[what].search)}/@${me.lat},${me.lon},14z`;

  return (
    <div className="page">
      <h1>{hi ? "मेरे पास" : "Near me"}</h1>
      <div className="nearhead">
        <SpotPicker label={hi ? "किसके पास" : "Around"} lang={lang} spot={me} onSpot={setMe} />
        <Tabs label={hi ? "क्या चाहिए" : "What do you need"}>
          {(Object.keys(KINDS) as What[]).map((k) => <button key={k} aria-pressed={k === what} onClick={() => setParams({ what: k }, { replace: true })}>{KINDS[k].name[i]}</button>)}
        </Tabs>
      </div>
      <p className="note">{KINDS[what].note[i]}</p>
      {failed && <p role="alert">{hi ? "नक्शे की सेवा अभी जवाब नहीं दे रही।" : "The map service isn't answering right now."} <button className="plain" onClick={() => setTries((n) => n + 1)}>{t(lang, "retry")}</button> <a className="plain" href={elsewhere} target="_blank" rel="noreferrer">{hi ? "Google Maps में खोजें" : "Search in Google Maps"}</a></p>}
      {!found && !failed && <div aria-busy="true">{[0, 1, 2, 3].map((n) => <div key={n} className="skelrow"><div className="skel dotty" /><div><div className="skel" /><div className="skel short" /></div></div>)}</div>}
      {found && !near.length && <p>{hi ? "यहाँ 5 किमी में नक्शे पर कुछ दर्ज नहीं है।" : "Nothing is marked on the map within 5 km."} <a className="plain" href={elsewhere} target="_blank" rel="noreferrer">{hi ? "Google Maps में खोजें" : "Search in Google Maps"}</a></p>}
      {near.length > 0 && (
        <div className="board nearboard handoff">
          <ul className="places">
            {near.map((x) => (
              <li key={`${x.lat},${x.lon}`}>
                <div><strong>{name(x)}</strong><span>{distance(x.far, hi)}{x.open === "24/7" && (hi ? ", चौबीसों घंटे" : ", open 24 hours")}{x.emergency && (hi ? ", आपात सेवा" : ", emergency ward")}</span></div>
                {x.phone && <a className="round-btn" href={`tel:${x.phone.split(/[;,]/)[0].replace(/[^+\d]/g, "")}`} aria-label={hi ? `${name(x)} को फ़ोन करें` : `Call ${name(x)}`}><PhoneIcon /></a>}
                <a className="plain" target="_blank" rel="noreferrer" href={mapsLink(me, x, x.far < 1500 ? "walk" : "ride")}>{hi ? "रास्ता" : "Directions"}</a>
              </li>
            ))}
          </ul>
          <Suspense fallback={<div className="mapbox skel" />}><NearMap me={me} things={near} /></Suspense>
        </div>
      )}
      <p className="note end">{hi ? "OpenStreetMap से, जिसे लोग मिलकर भरते हैं। कुछ जगहें छूट सकती हैं या बंद हो सकती हैं।" : "From OpenStreetMap, which volunteers keep up to date. A place can be missing or closed."}</p>
    </div>
  );
}
