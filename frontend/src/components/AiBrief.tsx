// AI daily brief: Gemini rewrites tomorrow's forecast into a short plan for students.
// Grounded on the forecast numbers only; the server falls back to a template brief without Gemini.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, factsOf, type Brief, type Forecast, type Lang } from "../api";
import { t } from "../i18n";
import { ArrowIcon, CheckIcon, SparkIcon } from "../icons";

export default function AiBrief({ forecast, lang }: { forecast: Forecast; lang: Lang }) {
  const [brief, setBrief] = useState<Brief | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    setFailed(false);
    api.brief(lang, factsOf(forecast))
      .then((b) => live && setBrief(b))
      .catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [lang, forecast]);

  if (failed && !brief) return null; // the forecast card above already has the reason and tip

  return (
    <section className="card aibrief" aria-busy={!brief}>
      <div className="spread">
        <div className="eyebrow ai"><SparkIcon /> {t(lang, "aiBrief")}</div>
        {brief && <span className={`badge ${brief.source}`} title={brief.model ?? undefined}>
          {brief.source === "gemini" ? "Gemini" : t(lang, "aiOffline")}</span>}
      </div>
      {!brief ? (
        <div className="skel-group" aria-label={t(lang, "aiWriting")}>
          <div className="skel h" /><div className="skel" /><div className="skel" /><div className="skel short" />
        </div>
      ) : (
        <div className="stagger">
          <h3>{brief.headline}</h3>
          <p className="summary">{brief.summary}</p>
          <ul className="checks">
            {brief.actions.map((a) => <li key={a}><span className="tick"><CheckIcon /></span>{a}</li>)}
          </ul>
          <Link to="/act" className="challenge">
            <span><small>{t(lang, "ecoChallenge")}</small>{brief.eco_challenge}</span>
            <span className="go">{t(lang, "doIt")} <ArrowIcon /></span>
          </Link>
          <p className="fineprint">{brief.disclaimer}{brief.source === "gemini" ? ` · ${t(lang, "aiNote")}` : ""}</p>
        </div>
      )}
    </section>
  );
}
