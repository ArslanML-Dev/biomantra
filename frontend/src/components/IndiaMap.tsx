// PM2.5 in 34 cities on a map of India, hour by hour for the next day. Tap a city to open its air.
import { useEffect, useMemo, useState } from "react";
import { divIcon, type LatLngTuple } from "leaflet";
import { Marker, Tooltip } from "react-leaflet";
import type { Lang } from "../api";
import { bandOf, clock, dayClock, isToday, type Hour } from "../air";
import { categoryName, t } from "../i18n";
import { PauseIcon, PlayIcon } from "../icons";
import { fetchHours, placeLabel, type Place } from "../places";
import PlainMap from "./PlainMap";

const city = (name: string, hi: string, lat: number, lon: number): Place => ({ name, hi, lat, lon });
const CITIES: Place[] = [
  city("Delhi", "दिल्ली", 28.652, 77.231), city("Lucknow", "लखनऊ", 26.839, 80.923), city("Kanpur", "कानपुर", 26.45, 80.33), city("Varanasi", "वाराणसी", 25.318, 82.974),
  city("Agra", "आगरा", 27.177, 78.008), city("Jaipur", "जयपुर", 26.912, 75.787), city("Jodhpur", "जोधपुर", 26.239, 73.024), city("Jaisalmer", "जैसलमेर", 26.916, 70.908),
  city("Chandigarh", "चंडीगढ़", 30.733, 76.779), city("Amritsar", "अमृतसर", 31.634, 74.872), city("Shimla", "शिमला", 31.105, 77.173), city("Dehradun", "देहरादून", 30.316, 78.032),
  city("Srinagar", "श्रीनगर", 34.084, 74.797), city("Leh", "लेह", 34.153, 77.577), city("Patna", "पटना", 25.594, 85.138), city("Ranchi", "राँची", 23.344, 85.31),
  city("Kolkata", "कोलकाता", 22.573, 88.364), city("Guwahati", "गुवाहाटी", 26.144, 91.736), city("Shillong", "शिलांग", 25.579, 91.893), city("Bhubaneswar", "भुवनेश्वर", 20.296, 85.825),
  city("Raipur", "रायपुर", 21.251, 81.63), city("Nagpur", "नागपुर", 21.146, 79.088), city("Bhopal", "भोपाल", 23.26, 77.413), city("Indore", "इंदौर", 22.72, 75.858),
  city("Ahmedabad", "अहमदाबाद", 23.023, 72.571), city("Mumbai", "मुंबई", 19.073, 72.883), city("Pune", "पुणे", 18.52, 73.857), city("Goa", "गोवा", 15.491, 73.828),
  city("Hyderabad", "हैदराबाद", 17.385, 78.487), city("Visakhapatnam", "विशाखापत्तनम", 17.687, 83.218), city("Bengaluru", "बेंगलुरु", 12.972, 77.594), city("Chennai", "चेन्नई", 13.083, 80.271),
  city("Kochi", "कोच्चि", 9.931, 76.267), city("Madurai", "मदुरै", 9.925, 78.12),
];
const BOUNDS: LatLngTuple[] = [[34.2, 70.5], [9.5, 92]];
const TONES = ["", "a", "b", "c", "d"];

export default function IndiaMap({ lang, onPlace }: { lang: Lang; onPlace: (p: Place) => void }) {
  const hi = lang === "hi";
  const [air, setAir] = useState<Hour[][] | null>(null);
  const [failed, setFailed] = useState(false);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);

  const load = () => { setFailed(false); fetchHours(CITIES, false).then((all) => setAir(all.map((h) => h.slice(0, 24)))).catch(() => setFailed(true)); };
  useEffect(load, []);
  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => setAt((n) => { if (n < 23) return n + 1; setPlaying(false); return n; }), 650);
    return () => clearInterval(id);
  }, [playing]);

  const ranked = useMemo(() => (air ? CITIES.map((p, i) => ({ p, pm: air[i][at]?.pm25 })).filter((c) => c.pm !== undefined).sort((a, b) => a.pm - b.pm) : []), [air, at]);
  const hour = air?.[0]?.[at];
  const when = hour ? (at === 0 ? (hi ? "अभी" : "Now") : isToday(hour.t) ? clock(hour.t, lang) : dayClock(hour.t, lang)) : "";
  const list = (cities: typeof ranked) => <ol>{cities.map(({ p, pm }) => <li key={p.name}><button onClick={() => onPlace(p)}><strong>{placeLabel(p, hi)}</strong><b className={`chip ${TONES[bandOf(pm).tier]}`}>{pm.toFixed(0)}</b></button></li>)}</ol>;
  return (
    <div className="india">
      <div>
        <PlainMap points={BOUNDS} className="quiet">
          {ranked.map(({ p, pm }) => (
            <Marker key={p.name} position={[p.lat, p.lon]} eventHandlers={{ click: () => onPlace(p) }} title={`${p.name}: ${pm.toFixed(0)}`}
              icon={divIcon({ className: `bead ${TONES[bandOf(pm).tier]}`, iconSize: [32, 22], html: pm.toFixed(0) })}>
              <Tooltip direction="top" offset={[0, -12]}>{placeLabel(p, hi)}, {categoryName(lang, bandOf(pm).name)}</Tooltip>
            </Marker>
          ))}
        </PlainMap>
        {failed ? <p role="alert">{hi ? "हवा अभी नहीं मिल रही।" : "The air is not available right now."} <button className="plain" onClick={load}>{t(lang, "retry")}</button></p> : (
          <div className="scrub">
            <button className="play" onClick={() => { if (!playing && at === 23) setAt(0); setPlaying(!playing); }} disabled={!air} aria-label={playing ? (hi ? "रोकें" : "Pause") : hi ? "24 घंटे चलाएँ" : "Play the 24 hours"}>{playing ? <PauseIcon /> : <PlayIcon />}</button>
            <input type="range" min={0} max={23} value={at} disabled={!air} onChange={(e) => { setPlaying(false); setAt(Number(e.target.value)); }} aria-label={hi ? "घंटा" : "Hour"} aria-valuetext={when} />
            <b>{when || t(lang, "loading")}</b>
          </div>
        )}
      </div>
      {ranked.length > 9 && (
        <div className="ends handoff">
          <div><h3>{hi ? "सबसे साफ़" : "Cleanest"}</h3>{list(ranked.slice(0, 5))}</div>
          <div><h3>{hi ? "सबसे ख़राब" : "Worst"}</h3>{list(ranked.slice(-5).reverse())}</div>
        </div>
      )}
    </div>
  );
}
