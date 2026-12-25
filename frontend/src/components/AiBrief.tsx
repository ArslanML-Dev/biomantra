// Daily brief: Gemini turns tomorrow's forecast into a short plan. Hidden when Gemini is off, because the
// server's stand-in text only repeats the forecast above.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, factsOf, type Brief, type Forecast, type Lang } from "../api";
import { t } from "../i18n";

export default function AiBrief({ forecast, lang }: { forecast: Forecast; lang: Lang }) {
  const [brief, setBrief] = useState<Brief | null>(null);

  useEffect(() => {
    let live = true;
    api.brief(lang, factsOf(forecast)).then((b) => live && setBrief(b)).catch(() => undefined);
    return () => { live = false; };
  }, [lang, forecast]);

  if (brief?.source !== "gemini") return null;
  return (
    <section className="band rule">
      <div className="wrap split">
        <div>
          <h2>{brief.headline}</h2>
          <p>{brief.summary}</p>
          <p className="note">{lang === "hi" ? "Gemini ने लिखा।" : "Written by Gemini."} {t(lang, "aiNote")}</p>
        </div>
        <div>
          <ul className="lines">{brief.actions.map((a) => <li key={a}>{a}</li>)}</ul>
          <Link className="plain" to="/act">{brief.eco_challenge}</Link>
        </div>
      </div>
    </section>
  );
}
