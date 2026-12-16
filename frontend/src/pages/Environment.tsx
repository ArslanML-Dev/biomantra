// Environment: every CPCB pollutant → National AQI, plus UV and heat stress, for campus or the user's own location.
// Data comes from Open-Meteo on this device; the AI card explains it in plain words. Sections reveal as you scroll.
import { useEffect, useState } from "react";
import { Geolocation } from "@capacitor/geolocation";
import { api, type EnvExplain, type Lang } from "../api";
import { BANDS, LABELS, fetchEnvironment, type EnvSnapshot } from "../environment";
import { useCountUp, useReveal } from "../components/hooks";
import { SparkleIcon } from "../icons";

const CAMPUS = { lat: 28.4725, lon: 77.4889 }; // same default as backend config LAT/LON

function Ring({ value, color }: { value: number; color: string }) {
  const shown = useCountUp(value, 1400);
  const pct = Math.min(1, shown / 500);
  return (
    <div className="ring" style={{ "--p": `${pct * 360}deg`, "--c": color } as React.CSSProperties}>
      <div><b>{shown.toFixed(0)}</b><span>AQI</span></div>
    </div>
  );
}

function Gauge({ value, max, color, label }: { value: number; max: number; color: string; label: string }) {
  const angle = -90 + Math.min(1, value / max) * 180;
  return (
    <svg className="gauge" viewBox="0 0 120 70" role="img" aria-label={label}>
      <path d="M10 62 A50 50 0 0 1 110 62" stroke="#e2dbc8" strokeWidth="10" fill="none" strokeLinecap="round" />
      <path d="M10 62 A50 50 0 0 1 110 62" stroke={color} strokeWidth="10" fill="none" strokeLinecap="round"
        pathLength={100} strokeDasharray={`${Math.min(1, value / max) * 100} 100`} className="gauge-arc" />
      <line x1="60" y1="62" x2="60" y2="20" stroke="#1b2a1e" strokeWidth="3" strokeLinecap="round"
        style={{ transform: `rotate(${angle}deg)`, transformOrigin: "60px 62px" }} className="needle" />
      <circle cx="60" cy="62" r="5" fill="#1b2a1e" />
    </svg>
  );
}

export default function Environment({ lang }: { lang: Lang }) {
  const hi = lang === "hi";
  const [where, setWhere] = useState<"campus" | "me">("campus");
  const [pos, setPos] = useState(CAMPUS);
  const [env, setEnv] = useState<EnvSnapshot | null>(null);
  const [error, setError] = useState("");
  const [explain, setExplain] = useState<EnvExplain | "loading" | null>(null);
  const ref = useReveal<HTMLDivElement>([env]);

  useEffect(() => {
    setError(""); setExplain(null);
    fetchEnvironment(pos.lat, pos.lon).then(setEnv).catch((e: Error) => setError(e.message));
  }, [pos]);

  const useMine = async () => {
    try {
      const p = await Geolocation.getCurrentPosition({ timeout: 15000 });
      setPos({ lat: p.coords.latitude, lon: p.coords.longitude }); setWhere("me");
    } catch { setError(hi ? "कृपया स्थान की अनुमति दें।" : "Please allow location access."); }
  };

  const ask = async () => {
    if (!env) return;
    setExplain("loading");
    try {
      setExplain(await api.explainEnv(lang, {
        aqi: env.aqi, band: env.band.name, uv: env.uv, feels_like: env.feelsLike, humidity: env.humidity,
        place: where === "me" ? "my location" : "campus",
        readings: env.readings.map((r) => ({ key: r.key, value: Number(r.value.toFixed(2)), index: r.index })),
      }));
    } catch (e) { setError((e as Error).message); setExplain(null); }
  };

  return (
    <div className="envpage" ref={ref}>
      <section className="envhero" style={env ? ({ "--c": env.band.color } as React.CSSProperties) : undefined}>
        <div className="eyebrow">{hi ? "पूरा पर्यावरण · अभी" : "Your whole environment · right now"}</div>
        <h1>{hi ? "सिर्फ़ PM2.5 नहीं। हवा की पूरी कहानी।" : "Not just PM2.5. The whole story of your air."}</h1>
        <div className="toggle" role="group">
          <button className={where === "campus" ? "on" : ""} onClick={() => { setWhere("campus"); setPos(CAMPUS); }}>{hi ? "कैंपस" : "Campus"}</button>
          <button className={where === "me" ? "on" : ""} onClick={useMine}>{hi ? "मेरी जगह" : "My location"}</button>
        </div>
        {error && <p className="error">{error}</p>}
        {!env && !error && <div className="skel big-skel" />}
        {env && (
          <div className="herobody">
            <Ring value={env.aqi} color={env.band.color} />
            <div>
              <div className="bandname">{hi ? env.band.hi : env.band.name}</div>
              <p>{hi ? "मुख्य प्रदूषक" : "Main pollutant"}: <b>{env.dominant.label}</b></p>
              <p className="muted">{LABELS[env.dominant.key][hi ? 2 : 1]}</p>
            </div>
          </div>
        )}
      </section>

      {env && (
        <>
          <section className="card reveal">
            <div className="eyebrow">{hi ? "छह प्रदूषक · CPCB सूचकांक" : "Six pollutants · CPCB sub-index"}</div>
            <h2>{hi ? "हवा में क्या है" : "What's in the air"}</h2>
            <div className="pgrid">
              {env.readings.map((r, k) => (
                <div key={r.key} className="pcard reveal" style={{ transitionDelay: `${k * 70}ms`, "--c": r.band.color } as React.CSSProperties}>
                  <div className="spread"><b>{r.label}</b><span className="pill">{hi ? r.band.hi : r.band.name}</span></div>
                  <div className="pval">{r.value < 10 ? r.value.toFixed(2) : r.value.toFixed(0)} <small>{r.unit}</small></div>
                  <div className="pbar"><i style={{ width: `${Math.min(100, r.index / 5)}%` }} /></div>
                  <p className="muted small">{LABELS[r.key][hi ? 2 : 1]}</p>
                </div>
              ))}
            </div>
            <div className="bandkey">{BANDS.map((b) => <span key={b.name} style={{ background: b.color }} title={b.name} />)}</div>
          </section>

          <section className="duo">
            <div className="card reveal">
              <div className="eyebrow">{hi ? "UV सूचकांक" : "UV index"}</div>
              <Gauge value={env.uv} max={12} color={env.uvBand.color} label={`UV ${env.uv}`} />
              <div className="gaugeval">{env.uv.toFixed(1)} <span>{hi ? env.uvBand.hi : env.uvBand.name}</span></div>
              <p className="muted small">{hi ? env.uvBand.adviceHi : env.uvBand.advice}</p>
            </div>
            <div className="card reveal">
              <div className="eyebrow">{hi ? "गर्मी का असर" : "Heat stress"}</div>
              <Gauge value={Math.max(0, env.feelsLike)} max={50} color={env.heat.color} label={`Feels like ${env.feelsLike}`} />
              <div className="gaugeval">{env.feelsLike.toFixed(0)}°C <span>{hi ? env.heat.hi : env.heat.name}</span></div>
              <p className="muted small">{env.temp.toFixed(0)}°C · {env.humidity.toFixed(0)}% RH · {env.wind.toFixed(0)} km/h. {hi ? env.heat.adviceHi : env.heat.advice}</p>
            </div>
          </section>

          <section className="card aibrief reveal">
            <div className="spread"><div className="eyebrow ai"><SparkleIcon /> {hi ? "AI से समझें" : "Explain my air"}</div>
              {explain && explain !== "loading" && <span className={`badge ${explain.source}`}>{explain.source === "gemini" ? "Gemini" : "Offline"}</span>}</div>
            {!explain && <button className="btn gold" style={{ marginTop: 10 }} onClick={ask}>{hi ? "आसान शब्दों में बताएँ" : "Explain it in plain words"}</button>}
            {explain === "loading" && <div className="typing"><i /><i /><i /></div>}
            {explain && explain !== "loading" && (
              <>
                <h3>{explain.headline}</h3>
                {explain.points.map((p) => <p key={p} className="summary">{p}</p>)}
                <ul className="checks">{explain.do_now.map((d) => <li key={d}><span className="tick">✓</span>{d}</li>)}</ul>
              </>
            )}
          </section>
          <p className="fineprint reveal">
            {hi ? "स्रोत: Open-Meteo (CAMS मॉडल, घंटेवार मान)। CPCB का आधिकारिक AQI 24 घंटे/8 घंटे के औसत से बनता है, इसलिए यह संकेतक है। जागरूकता के लिए, चिकित्सा सलाह नहीं।"
              : "Source: Open-Meteo (CAMS model, hourly values). The official CPCB AQI uses 24 h / 8 h averages, so this is indicative. Awareness, not medical advice."}
            {" "}{new Date(env.at + "Z").toLocaleString()}
          </p>
        </>
      )}
    </div>
  );
}
