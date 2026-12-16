// "Best time outside": next-36-hour PM2.5 bars, the cleanest 2-hour window, and advice for the chosen profile.
import { useState } from "react";
import type { Forecast, Lang } from "../api";
import { categoryName } from "../i18n";

type Profile = "general" | "sensitive" | "athlete" | "carer";
const PROFILE_KEY = "profile";
const PROFILES: Record<Profile, [string, string]> = {
  general: ["Everyone", "सभी"],
  sensitive: ["Asthma / sensitive", "दमा / संवेदनशील"],
  athlete: ["Runner / sports", "दौड़ / खेल"],
  carer: ["With kids or elders", "बच्चों/बुज़ुर्गों के साथ"],
};
// Advice per profile and CPCB tier (1 good/satisfactory … 4 very poor/severe). Awareness, not medical advice.
const ADVICE: Record<Profile, [string, string][]> = {
  general: [
    ["Air is fine. Plan outdoor time freely.", "हवा ठीक है। बाहर का समय आराम से तय करें।"],
    ["Fine for most people. Prefer the clean window for long walks.", "ज़्यादातर लोगों के लिए ठीक। लंबी सैर साफ़ समय में करें।"],
    ["Keep outdoor time short and use the clean window. Carry an N95.", "बाहर कम समय रहें, साफ़ समय चुनें। N95 साथ रखें।"],
    ["Stay indoors where you can. Go out only if needed, with an N95.", "हो सके तो अंदर रहें। ज़रूरत हो तभी N95 पहनकर निकलें।"],
  ],
  sensitive: [
    ["Good air. Keep your usual inhaler or medicine with you as always.", "हवा अच्छी है। अपनी दवा/इनहेलर हमेशा की तरह साथ रखें।"],
    ["Limit long or hard exertion outside. Use the clean window.", "बाहर लंबी या भारी मेहनत कम करें। साफ़ समय चुनें।"],
    ["Avoid exertion outside. Keep medicine handy. N95 if you must go out.", "बाहर मेहनत न करें। दवा पास रखें। बाहर जाएँ तो N95।"],
    ["Stay indoors with windows closed. Seek medical help for breathing trouble.", "खिड़कियाँ बंद रखकर अंदर रहें। साँस में तकलीफ़ हो तो डॉक्टर से मिलें।"],
  ],
  athlete: [
    ["Great for a run or game.", "दौड़ या खेल के लिए बढ़िया।"],
    ["Run in the clean window; ease off if you feel chest discomfort.", "साफ़ समय में दौड़ें; सीने में असहजता हो तो रुकें।"],
    ["Move hard sessions indoors or cut them short. Breathing hard pulls in more PM2.5.", "भारी कसरत अंदर करें या छोटी रखें। तेज़ साँस से ज़्यादा PM2.5 अंदर जाता है।"],
    ["Skip outdoor training today. Train indoors.", "आज बाहर ट्रेनिंग न करें। अंदर कसरत करें।"],
  ],
  carer: [
    ["Good day for kids to play outside.", "बच्चों के बाहर खेलने के लिए अच्छा दिन।"],
    ["Outdoor play is fine; keep it to the clean window for long play.", "बाहर खेल ठीक है; लंबा खेल साफ़ समय में रखें।"],
    ["Keep kids' and elders' outdoor time short. Play indoors where possible.", "बच्चों और बुज़ुर्गों का बाहर का समय कम रखें। हो सके तो अंदर खेलें।"],
    ["Keep children and elders indoors with windows closed.", "बच्चों और बुज़ुर्गों को खिड़कियाँ बंद रखकर अंदर रखें।"],
  ],
};
// CPCB tier (1–4) and colour of a PM2.5 value, same bands as backend forecast.BANDS.
const BANDS: [number, number, string][] = [[30, 1, "#00B050"], [60, 1, "#92D050"], [90, 2, "#FFFF00"], [120, 3, "#FF9900"], [250, 4, "#FF0000"], [Infinity, 4, "#C00000"]];
const band = (pm: number) => BANDS.find(([hi]) => pm <= hi)!;

const hourIst = (iso: string, lang: Lang) =>
  new Date(iso).toLocaleTimeString(lang === "hi" ? "hi-IN" : "en-IN", { hour: "numeric", timeZone: "Asia/Kolkata" });
const dayIst = (iso: string, lang: Lang) =>
  new Date(iso).toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", { weekday: "short", timeZone: "Asia/Kolkata" });

export default function OutlookCard({ forecast, lang }: { forecast: Forecast; lang: Lang }) {
  const [profile, setProfile] = useState<Profile>(() => (localStorage.getItem(PROFILE_KEY) as Profile) || "general");
  const hi = lang === "hi";
  const hours = forecast.outlook ?? [];
  const best = forecast.best_window;
  const max = Math.max(60, ...hours.map((h) => h.pm25));
  const choose = (p: Profile) => { setProfile(p); localStorage.setItem(PROFILE_KEY, p); };
  const advice = ADVICE[profile][Math.min(4, Math.max(1, forecast.tier)) - 1][hi ? 1 : 0]; // tomorrow's CPCB tier

  return (
    <div className="card">
      <div className="eyebrow">{hi ? "बाहर जाने का सबसे अच्छा समय" : "Best time to be outside"}</div>
      {best ? (
        <p className="reason" style={{ marginTop: 4 }}>
          <strong>{dayIst(best.start, lang)} {hourIst(best.start, lang)}–{hourIst(best.end, lang)}</strong>
          {" · "}{best.pm25.toFixed(0)} µg/m³, {categoryName(lang, best.category)}
        </p>
      ) : <p className="muted">{hi ? "घंटेवार पूर्वानुमान अभी उपलब्ध नहीं।" : "Hourly outlook not available right now."}</p>}

      {hours.length > 1 && (
        <div className="outlook" role="img" aria-label={hi ? "अगले 36 घंटे का PM2.5" : "PM2.5 for the next 36 hours"}>
          {hours.map((h) => {
            const inBest = best && h.t >= best.start && h.t < best.end;
            return <span key={h.t} title={`${hourIst(h.t, lang)}: ${h.pm25.toFixed(0)} µg/m³`}
              className={inBest ? "best" : undefined}
              style={{ height: `${Math.max(6, (h.pm25 / max) * 100)}%`, background: band(h.pm25)[2] }} />;
          })}
        </div>
      )}
      {hours.length > 1 && <div className="scalelabels"><span>{hourIst(hours[0].t, lang)}</span><span>+36 h</span></div>}

      <div className="profiles" role="group" aria-label={hi ? "आपकी प्रोफ़ाइल" : "Your profile"}>
        {(Object.keys(PROFILES) as Profile[]).map((p) => (
          <button key={p} className={profile === p ? "on" : ""} aria-pressed={profile === p} onClick={() => choose(p)}>
            {PROFILES[p][hi ? 1 : 0]}</button>
        ))}
      </div>
      <p className="tip"><span>{advice}</span></p>
      <p className="fineprint">
        {hi ? "घंटेवार आँकड़े: Open-Meteo CAMS पूर्वानुमान (हमारा मॉडल नहीं)।" : "Hourly bars: Open-Meteo CAMS forecast (not our model)."} {forecast.disclaimer}
      </p>
    </div>
  );
}
