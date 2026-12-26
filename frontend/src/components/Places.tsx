// The air in several places side by side: now, the next 24 hours, and the best time to go out.
import { useEffect, useState } from "react";
import type { Lang } from "../api";
import { bandOf, cleanest, span, type Hour } from "../air";
import { categoryName } from "../i18n";
import { CloseIcon } from "../icons";
import { useToast } from "./Toast";
import { CAMPUS, SUGGESTED, fetchHours, placeLabel, samePlace, savePlaces, savedPlaces, type Place } from "../places";

export default function Places({ lang, place, onPlace }: { lang: Lang; place: Place; onPlace: (p: Place) => void }) {
  const hi = lang === "hi";
  const toast = useToast();
  const [saved, setSaved] = useState(savedPlaces);
  const [air, setAir] = useState<Record<string, Hour[]>>({});
  useEffect(() => setSaved(savedPlaces()), [place]); // the picker may have just added one
  const shown = [CAMPUS, ...(saved.length ? saved : SUGGESTED)];
  const key = (p: Place) => `${p.lat},${p.lon}`;
  const keys = shown.map(key).join(" ");

  useEffect(() => {
    let live = true;
    fetchHours(shown).then((all) => live && setAir(Object.fromEntries(all.map((h, i) => [key(shown[i]), h.slice(0, 24)])))).catch(() => undefined);
    return () => { live = false; };
  }, [keys]); // eslint-disable-line react-hooks/exhaustive-deps -- keys stands for the list of places

  const remove = (p: Place) => {
    const next = saved.filter((s) => !samePlace(s, p)); savePlaces(next); setSaved(next);
    toast(hi ? `${placeLabel(p, hi)} हटाया` : `${p.name} removed`, "info", { label: hi ? "वापस लाएँ" : "Undo", run: () => { savePlaces(saved); setSaved(saved); } });
  };
  const top = Math.max(60, ...Object.values(air).flat().map((h) => h.pm25)); // one scale, so the rows compare fairly
  const sorted = [...shown].sort((a, b) => (air[key(a)]?.[0]?.pm25 ?? 1e9) - (air[key(b)]?.[0]?.pm25 ?? 1e9));

  return (
    <section className="band rule">
      <div className="wrap">
        <h2>{hi ? "जगहों की तुलना" : "Compare places"}</h2>
        <p>{saved.length ? (hi ? "अभी सबसे साफ़ हवा सबसे ऊपर।" : "Cleanest right now at the top.")
          : (hi ? "अभी सबसे साफ़ हवा सबसे ऊपर। अपना शहर जोड़ने के लिए ऊपर \"जगह बदलें\" दबाएँ।" : "Cleanest right now at the top. To add your own town, use Change place above.")}</p>
        <ul className="compare">
          {sorted.map((p) => {
            const hours = air[key(p)], best = hours && cleanest(hours, 2);
            return (
              <li key={key(p)}>
                <button onClick={() => { onPlace(p); window.scrollTo({ top: 0, behavior: "smooth" }); }} aria-current={samePlace(p, place) || undefined}>
                  <strong>{placeLabel(p, hi)}</strong>
                  <b>{hours?.[0]?.pm25.toFixed(0) ?? ""}</b>
                  <span className="mini" aria-hidden="true">{hours?.map((h) => <i key={h.t} className={["", "a", "b", "c", "d"][bandOf(h.pm25).tier]} style={{ height: `${Math.max(6, (h.pm25 / top) * 100)}%` }} />)}</span>
                  <small>{hours?.[0] && `${categoryName(lang, bandOf(hours[0].pm25).name)}. `}{best && (hi ? `सबसे अच्छा समय ${span(best, lang)}` : `Best time ${span(best, lang)}`)}</small>
                </button>
                {saved.some((s) => samePlace(s, p)) && <button className="close" onClick={() => remove(p)} aria-label={hi ? `${placeLabel(p, hi)} हटाएँ` : `Remove ${p.name}`}><CloseIcon /></button>}
              </li>
            );
          })}
        </ul>
        <p className="note">{hi ? "PM2.5, µg/m³, अगले 24 घंटे। CAMS मॉडल से इलाके का औसत, किसी एक गली का नहीं।" : "PM2.5 in µg/m³ over the next 24 hours, from the CAMS model. It is an average for the area, not one street."}</p>
      </div>
    </section>
  );
}
