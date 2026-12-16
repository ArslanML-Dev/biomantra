// Home: tomorrow's PM2.5 forecast (hero card + CPCB scale), the AI brief, best time outside, the reason, tip and 48-h chart, and EN/हिं.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { api, cachedForecast, type Forecast, type Lang, type User } from "../api";
import { categoryName, t } from "../i18n";
import { ArrowIcon, LeafIcon, RefreshIcon } from "../icons";
import AiBrief from "../components/AiBrief";
import OutlookCard from "../components/OutlookCard";
import Explainer from "../components/Explainer";
import PmChart from "../components/PmChart";
import { useCountUp } from "../components/hooks";

type Props = { lang: Lang; setLang: (l: Lang) => void; user: User | null; onSwitchUser: () => void };

// CPCB PM2.5 bands (upper bound, colour), same as backend forecast.BANDS. Shown as six equal segments.
const BANDS: [number, string][] = [[30, "#00B050"], [60, "#92D050"], [90, "#FFFF00"], [120, "#FF9900"], [250, "#FF0000"], [400, "#C00000"]];

/** Position (0–100 %) of a PM2.5 value on the six equal-width CPCB segments. */
function scalePos(pm: number): number {
  let lo = 0;
  for (let i = 0; i < BANDS.length; i++) {
    const hi = BANDS[i][0];
    if (pm <= hi || i === BANDS.length - 1) return ((i + Math.min(1, (pm - lo) / (hi - lo))) / BANDS.length) * 100;
    lo = hi;
  }
  return 100;
}

// air motes drifting up through the hero: [left %, size px, duration s, sideways drift px, delay s]
const MOTES: [number, number, number, number, number][] = [
  [8, 3, 9, 30, 0], [18, 2, 12, -20, 2], [30, 4, 10, 40, 4], [44, 2, 8, -30, 1], [57, 3, 11, 25, 3],
  [66, 5, 13, -40, 5], [74, 2, 9, 20, 2.5], [83, 3, 10, -25, 0.5], [92, 4, 12, 30, 6], [38, 2, 14, 15, 7],
];

const RETRY_SECONDS = [5, 10, 20, 30]; // automatic retries while the free server wakes up
const REFRESH_MS = 30 * 60 * 1000; // refresh the forecast every 30 min while the tab is visible

export default function Home({ lang, setLang, user, onSwitchUser }: Props) {
  const [forecast, setForecast] = useState<Forecast | null>(() => cachedForecast(lang));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [slow, setSlow] = useState(false); // still loading after 4 s: the free server is probably waking up
  const [attempt, setAttempt] = useState(0); // bumped by "Try again", the auto-retry and the 30-min refresh
  const [countdown, setCountdown] = useState(0);
  const failures = useRef(0);

  useEffect(() => {
    let live = true;
    setError("");
    setSlow(false);
    setLoading(true);
    setForecast((f) => cachedForecast(lang) ?? f);
    const timer = setTimeout(() => setSlow(true), 4000);
    api.forecast(lang)
      .then((f) => { if (live) { setForecast(f); failures.current = 0; } })
      .catch((e: Error) => live && setError(e.message))
      .finally(() => { clearTimeout(timer); if (live) setLoading(false); });
    return () => { live = false; clearTimeout(timer); };
  }, [lang, attempt]);

  // Auto-retry with growing pauses, so a cold start fixes itself without a tap.
  useEffect(() => {
    if (!error || failures.current >= RETRY_SECONDS.length) return;
    let left = RETRY_SECONDS[failures.current++];
    setCountdown(left);
    const tick = setInterval(() => {
      left -= 1;
      setCountdown(left);
      if (left <= 0) { clearInterval(tick); setAttempt((n) => n + 1); }
    }, 1000);
    return () => clearInterval(tick);
  }, [error]);

  // Keep the page fresh if it stays open (the server caches forecasts for 30 min).
  useEffect(() => {
    const id = setInterval(() => document.visibilityState === "visible" && setAttempt((n) => n + 1), REFRESH_MS);
    return () => clearInterval(id);
  }, []);

  const shownValue = useCountUp(forecast?.pm25_tomorrow ?? 0);
  const retryNow = () => { failures.current = 0; setAttempt((n) => n + 1); };

  return (
    <div className="fadein">
      <div className="spread" style={{ margin: "2px 0 14px" }}>
        <span className="muted greet">
          {user && <><span>{t(lang, "hello")}, <strong style={{ color: "var(--ink)" }}>{user.name}</strong></span>
            <button className="linkbtn" onClick={onSwitchUser}>{t(lang, "switchUser")}</button></>}
        </span>
        <div className="toggle" role="group" aria-label="Language">
          <button className={lang === "en" ? "on" : ""} aria-pressed={lang === "en"} onClick={() => setLang("en")}>EN</button>
          <button className={lang === "hi" ? "on" : ""} aria-pressed={lang === "hi"} onClick={() => setLang("hi")}>हिं</button>
        </div>
      </div>

      <div className="card forecast" style={forecast ? ({ "--cat": forecast.color } as React.CSSProperties) : undefined}>
        <div className="motes" aria-hidden="true">
          {MOTES.map(([x, sz, d, dx, delay]) => <i key={x} style={{ "--x": `${x}%`, "--s": `${sz}px`, "--d": `${d}s`, "--dx": `${dx}px`, "--delay": `${delay}s` } as React.CSSProperties} />)}
        </div>
        <div className="spread">
          <div className="eyebrow">{t(lang, "tomorrow")}</div>
          {forecast && loading && <span className="live"><RefreshIcon /> {t(lang, "updating")}</span>}
        </div>
        {error && !forecast && (
          <div className="fadein">
            <p className="error" style={{ color: "#ffb4a8" }}>{error}</p>
            {countdown > 0 && <p className="muted">{t(lang, "retryIn")} {countdown}s…</p>}
            <button className="btn ghost onDark" onClick={retryNow}>{t(lang, "retry")}</button>
          </div>
        )}
        {!forecast && !error && (
          <div aria-busy="true">
            <div className="skel dark big-skel" /><div className="skel dark chip-skel" /><div className="skel dark bar-skel" />
            <p className="muted" style={{ marginTop: 12 }}>{t(lang, slow ? "waking" : "loading")}</p>
          </div>
        )}
        {forecast && (
          <>
            <div className="big" aria-label={`${forecast.pm25_tomorrow.toFixed(0)} µg/m³`}>{shownValue.toFixed(0)}<small>µg/m³ PM2.5</small></div>
            <span className="chip"><span className="dot" />{categoryName(lang, forecast.category)}</span>
            <div className="scale">
              {BANDS.map(([, c]) => <span key={c} style={{ background: c }} />)}
              <i style={{ left: `${scalePos(shownValue)}%` }} />
            </div>
            <div className="scalelabels"><span>{categoryName(lang, "Good")}</span><span>{categoryName(lang, "Severe")}</span></div>
            <div className="stats">
              <div className="stat"><div className="v">{forecast.pm25_now.toFixed(0)}</div><div className="k">{t(lang, "now")} · µg/m³</div></div>
              <div className="stat"><div className="v">±{forecast.model.test_mae.toFixed(0)}</div><div className="k">{t(lang, "typicalError")}</div></div>
            </div>
            {error && <p className="muted" style={{ marginTop: 12 }}>{t(lang, "staleNote")} · {countdown > 0 ? `${t(lang, "retryIn")} ${countdown}s` : <button className="linkbtn onDark" onClick={retryNow}>{t(lang, "retry")}</button>}</p>}
          </>
        )}
      </div>

      <Explainer lang={lang} />

      {forecast && <AiBrief forecast={forecast} lang={lang} />}

      {forecast && <OutlookCard forecast={forecast} lang={lang} />}

      <Link to="/air" className="card teaser">
        <div>
          <div className="eyebrow">{lang === "hi" ? "नया · पूरा पर्यावरण" : "New · your whole environment"}</div>
          <h3>{lang === "hi" ? "छह प्रदूषक, UV और गर्मी, किसी भी जगह" : "Six pollutants, UV and heat, anywhere you are"}</h3>
          <p className="muted">{lang === "hi" ? "AI आसान शब्दों में समझाता है।" : "With AI that explains it in plain words."}</p>
        </div>
        <span className="teaser-go"><ArrowIcon /></span>
      </Link>

      {forecast && (
        <div className="card">
          <div className="eyebrow">{lang === "hi" ? "क्यों" : "Why"}</div>
          <p className="reason">{forecast.reason}</p>
          <p className="tip"><span style={{ color: "var(--good)", flexShrink: 0 }}><LeafIcon /></span><span>{forecast.tip}</span></p>
          {forecast.history && forecast.history.length > 1 && (
            <>
              <div className="eyebrow" style={{ marginTop: 18 }}>{t(lang, "last48")}</div>
              <PmChart history={forecast.history} tomorrow={forecast.pm25_tomorrow} color={forecast.color} lang={lang} />
            </>
          )}
          <p className="fineprint">
            {forecast.disclaimer} · LightGBM · {forecast.stale && <>{t(lang, "staleNote")} · </>}
            {new Date(forecast.generated_at).toLocaleString()}
          </p>
        </div>
      )}

      <div className="row">
        <Link to="/act" className="btn gold">{t(lang, "takeAction")} <ArrowIcon /></Link>
        <Link to="/leaderboard" className="btn">{t(lang, "leaderboard")}</Link>
      </div>
    </div>
  );
}
