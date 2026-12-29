// Week ahead: which of the next 7 days bring a storm, heavy rain, dangerous heat, strong wind or severe cold, and what to do.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { dateTime } from "../air";
import type { Lang } from "../api";
import PlacePicker from "../components/PlacePicker";
import Problem from "../components/Problem";
import { chosenPlace, type Place } from "../places";
import { dayName, fetchWeek, risksOf, type Day } from "../week";
import Sky from "../components/Sky";

const whole = (n: number | null, unit: string) => (n === null ? "?" : `${n > 0 && n < 1 ? "<1" : n.toFixed(0)}${unit}`);

export default function Week({ lang }: { lang: Lang }) {
  const hi = lang === "hi", i = hi ? 1 : 0;
  const [place, setPlace] = useState<Place>(chosenPlace);
  const [week, setWeek] = useState<{ days: Day[]; at: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    setWeek(null);
    fetchWeek(place).then((w) => live && setWeek(w)).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [place, tries]);

  const first = week?.days.find((d) => risksOf(d).length);
  const partly = (d: Day) => [d.code, d.rain, d.gust, d.feels, d.low].includes(null);
  const unknown = week?.days.some(partly);
  const title = !week ? (hi ? "आगे के 7 दिन" : "The week ahead")
    : first ? (hi ? `${dayName(first.date, lang)}: ${risksOf(first)[0].name[1]}` : `${risksOf(first)[0].name[0]} ${/^To/.test(dayName(first.date, lang)) ? dayName(first.date, lang).toLowerCase() : `on ${dayName(first.date, lang)}`}`)
      : hi ? `अगले ${week.days.length} दिन कोई ख़तरनाक मौसम नहीं दिख रहा` : `No dangerous weather in sight for ${week.days.length} days`;
  return (
    <>
      <Sky title={title}>
        <PlacePicker lang={lang} place={place} onPlace={setPlace} />
      </Sky>
    <div className="page">
      {failed && <Problem text={hi ? "मौसम अभी नहीं मिल रहा।" : "The weather is not available right now."} lang={lang} onRetry={() => setTries((n) => n + 1)} />}
      {!week && !failed && <div aria-busy="true"><div className="skel big" /><div className="skel" /></div>}
      {week && (
        <ul className="gases days">
          {week.days.map((d) => {
            const risks = risksOf(d);
            return (
              <li key={d.date} className={risks.length ? "risky" : undefined}>
                <strong>{dayName(d.date, lang)}</strong>
                <b>{whole(d.feels, "°")}<small> {hi ? "जैसा लगेगा" : "feels like"}</small></b>
                <span>{hi ? "बारिश" : "Rain"} {whole(d.rain, " mm")}</span>
                <div>{risks.length ? risks.map((r) => <p key={r.kind}><strong>{r.name[i]}.</strong> {r.todo[i]} {r.help && <Link to={`/help?what=${r.help}`}>{hi ? "क्या करें" : "What to do"}</Link>}</p>)
                  : <p className="note">{partly(d) ? (hi ? "पूरा अनुमान नहीं मिला" : "The forecast for this day is incomplete") : hi ? "कोई ख़तरा नहीं दिख रहा" : "Nothing dangerous in sight"}</p>}</div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="note end">{unknown && (hi ? "कुछ आँकड़े नहीं मिले, वे ? से दिखाए गए हैं। " : "Some values are missing and shown as ?. ")}
        {hi ? "यह Open-Meteo के मौसम मॉडल का अनुमान है, सरकारी चेतावनी नहीं। अचानक आई तेज़ बारिश या नदी की बाढ़ इसमें छूट सकती है। चेतावनी हो तो सरकारी सलाह मानें: "
          : "This is a forecast from Open-Meteo's weather models, not an official warning. It can miss a sudden cloudburst, and it does not predict river floods. When there is a warning, follow the official advice: "}
        <a href="https://sachet.ndma.gov.in/" target="_blank" rel="noreferrer">{hi ? "NDMA सचेत" : "NDMA Sachet"}</a>, <a href="https://mausam.imd.gov.in/" target="_blank" rel="noreferrer">{hi ? "मौसम विभाग" : "India Meteorological Department"}</a>. {week && dateTime(week.at, lang)}</p>
    </div>
    </>
  );
}
