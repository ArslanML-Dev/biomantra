// Air: the six CPCB pollutants, UV and heat right now, for the campus or any place in India, and places side by side.
// Data comes from Open-Meteo on this device, so it costs the server nothing.
import { lazy, Suspense, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { dateTime, hourIn } from "../air";
import { api, type EnvExplain, type Lang } from "../api";
import { LABELS, fetchEnvironment, type EnvSnapshot } from "../environment";
import { t } from "../i18n";
import PlacePicker from "../components/PlacePicker";
import Places from "../components/Places";
import IndiaMapFallback from "../components/MapWait";
import View from "../components/View";
import { chosenPlace, choosePlace, placeLabel, type Place } from "../places";
import Sky from "../components/Sky";

const IndiaMap = lazy(() => import("../components/IndiaMap")); // the map library is large, so it loads only when opened

export default function Environment({ lang }: { lang: Lang }) {
  const hi = lang === "hi";
  const [pos, setPos] = useState<Place>(chosenPlace);
  const [env, setEnv] = useState<EnvSnapshot | null>(null);
  const [error, setError] = useState("");
  const [explain, setExplain] = useState<EnvExplain | "loading" | null>(null);

  useEffect(() => {
    let live = true;
    setError("");
    setExplain(null);
    fetchEnvironment(pos.lat, pos.lon).then((e) => live && setEnv(e))
      .catch(() => live && setError(hi ? "हवा के आँकड़े अभी नहीं मिल रहे। थोड़ी देर में फिर कोशिश करें।" : "Air data is not available right now. Please try again in a few minutes."));
    return () => { live = false; };
  }, [pos]); // eslint-disable-line react-hooks/exhaustive-deps -- a language change needs no new data

  const ask = async () => {
    if (!env) return;
    setExplain("loading");
    try {
      setExplain(await api.explainEnv(lang, {
        aqi: env.aqi, band: env.band.name, uv: env.uv, feels_like: env.feelsLike, humidity: env.humidity,
        place: pos.name.slice(0, 40),
        readings: env.readings.map((r) => ({ key: r.key, value: Number(r.value.toFixed(2)), index: r.index })),
      }));
    } catch (e) { setError((e as Error).message); setExplain(null); }
  };

  const [params, setParams] = useSearchParams();
  const choose = (p: Place) => { choosePlace(p); setPos(p); setParams({}); window.scrollTo(0, 0); };
  if (params.get("view") === "map") {
    return (
      <>
        <Sky title={hi ? "पूरे भारत की हवा" : "Air across India"}>
        <p>{hi ? "अगले 24 घंटे चलाएँ और देखें हवा कहाँ साफ़ या ख़राब होती है। शहर दबाकर उसकी हवा खोलें।" : "Play the next 24 hours and watch where the air clears or thickens. Tap a city to open it."}</p>
        </Sky>
      <div className="page">
        <Suspense fallback={<IndiaMapFallback />}><IndiaMap lang={lang} onPlace={choose} /></Suspense>
        <p className="note end">{hi ? "PM2.5, µg/m³। Open-Meteo CAMS मॉडल से शहर के इलाके का औसत।" : "PM2.5 in µg/m³. An average for each city's area from the Open-Meteo CAMS model."}</p>
      </div>
      </>
    );
  }

  const band = env && (hi ? env.band.hi : env.band.name);
  const title = env ? (hi ? `${placeLabel(pos, true)}: हवा अभी ${band} है` : pos.name === "Where I am" ? `The air here is ${band!.toLowerCase()} right now` : `${pos.name === "Campus" ? "Campus air" : `The air in ${pos.name}`} is ${band!.toLowerCase()} right now`) : hi ? "हवा अभी" : "The air right now";
  return (
    <>
      <View photo="campus" pm={env?.readings.find((r) => r.key === "pm2_5")?.value ?? 80} hour={hourIn(new Date().toISOString()) + 0.5} lang={lang} title={title} className="air">
        {env && <p className="lead">{hi ? `AQI ${env.aqi}। सबसे ज़्यादा असर ${env.dominant.label} का है। ` : `AQI ${env.aqi}. ${env.dominant.label} counts the most. `}{LABELS[env.dominant.key][hi ? 2 : 1]}</p>}
        {!env && !error && <p className="lead">{t(lang, "loading")}</p>}
        {error && <p className="lead" role="alert">{error}</p>}
        <PlacePicker lang={lang} place={pos} onPlace={setPos} />
      </View>
      <Places lang={lang} place={pos} onPlace={choose} />

      {env && (
        <>
          <section className="band">
            <div className="wrap">
              <h2>{hi ? "हवा में क्या है" : "What is in the air"}</h2>
              <ul className="gases">
                {env.readings.map((r) => (
                  <li key={r.key}>
                    <strong>{r.label}</strong>
                    <b>{r.value < 10 ? r.value.toFixed(1) : r.value.toFixed(0)}<small> {r.unit}</small></b>
                    <span>{hi ? r.band.hi : r.band.name}<i aria-hidden="true"><u style={{ width: `${Math.min(100, r.index / 5)}%` }} /></i></span>
                    <p>{LABELS[r.key][hi ? 2 : 1]}</p>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="band pollen">
            <div className="wrap halves">
              <div>
                <div className="figure mid">{env.uv.toFixed(0)}<small>{hi ? "UV सूचकांक, " : "UV index, "}{hi ? env.uvBand.hi : env.uvBand.name.toLowerCase()}</small></div>
                <p>{hi ? env.uvBand.adviceHi : env.uvBand.advice}</p>
              </div>
              <div>
                <div className="figure mid">{env.feelsLike.toFixed(0)}°<small>{hi ? `महसूस होता है। असल में ${env.temp.toFixed(0)}°C, नमी ${env.humidity.toFixed(0)}%, हवा ${env.wind.toFixed(0)} km/h` : `Feels like. It is ${env.temp.toFixed(0)}°C, ${env.humidity.toFixed(0)}% humidity, wind ${env.wind.toFixed(0)} km/h`}</small></div>
                <p>{hi ? env.heat.adviceHi : env.heat.advice}</p>
              </div>
            </div>
          </section>

          <section className="band">
            <div className="wrap split">
              <div>
                <h2>{hi ? "इसका मतलब क्या है?" : "What does it mean?"}</h2>
                <p className="note">{hi ? "स्रोत: Open-Meteo (CAMS मॉडल, घंटेवार)। CPCB का आधिकारिक AQI 24 घंटे के औसत से बनता है, इसलिए यह संकेत भर है। चिकित्सा सलाह नहीं।"
                  : "From Open-Meteo (CAMS model, hourly). The official CPCB AQI uses 24 hour averages, so treat this as a guide. It is not medical advice."} {dateTime(`${env.at}Z`, lang)}</p>
              </div>
              <div aria-live="polite">
                {!explain && <button className="btn" onClick={ask}>{hi ? "आसान शब्दों में बताएँ" : "Explain it in plain words"}</button>}
                {explain === "loading" && <p>{t(lang, "loading")}</p>}
                {explain && explain !== "loading" && (
                  <><h3>{explain.headline}</h3>{explain.points.map((p) => <p key={p}>{p}</p>)}
                    <ul className="lines">{explain.do_now.map((d) => <li key={d}>{d}</li>)}</ul></>
                )}
              </div>
            </div>
          </section>
        </>
      )}
    </>
  );
}
