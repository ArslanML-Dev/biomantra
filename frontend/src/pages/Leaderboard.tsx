// Leaderboard: Users / Institutions tabs, ranked list and weekly goal progress bars.
import { useEffect, useState } from "react";
import { api, type Lang, type LeaderRow, type Digest, type Stats, type User } from "../api";
import { t } from "../i18n";

type Scope = "users" | "institutions";

export default function Leaderboard({ lang, user }: { lang: Lang; user: User | null }) {
  const [scope, setScope] = useState<Scope>("institutions");
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [error, setError] = useState("");
  const [stats, setStats] = useState<Stats | null>(null);
  const [digest, setDigest] = useState<Digest | null>(null);
  useEffect(() => { api.stats().then(setStats).catch(() => undefined); }, []);
  useEffect(() => { api.digest(lang).then(setDigest).catch(() => undefined); }, [lang]);

  useEffect(() => {
    setRows(null);
    setError("");
    api.leaderboard(scope).then(setRows).catch((e: Error) => setError(e.message));
  }, [scope]);

  /** True for the signed-in user's own row (or their institution on the institutions tab). */
  const mine = (r: LeaderRow) => !!user && (scope === "users" ? r.id === user.id : r.id === user.institution_id);

  const hi = lang === "hi";
  const impact = stats && (
    <div className="card fadein">
      <div className="eyebrow">{hi ? "कैंपस पर असर" : "Campus impact"}</div>
      <div className="impact">
        <div><b>{stats.actions.approved}</b><span>{hi ? "सत्यापित कदम" : "verified actions"}</span></div>
        <div><b>{stats.hotspots.cleaned}/{stats.hotspots.reported}</b><span>{hi ? "हॉटस्पॉट साफ़" : "hotspots cleaned"}</span></div>
        <div><b>{stats.median_hours_to_clean ?? "–"}{stats.median_hours_to_clean !== null && " h"}</b><span>{hi ? "सफ़ाई में औसत समय" : "median time to clean"}</span></div>
        <div><b>{stats.active_this_week}</b><span>{hi ? "इस हफ़्ते सक्रिय" : "active this week"}</span></div>
      </div>
      {digest && (
        <div className="digest">
          <div className="spread" style={{ marginTop: 14 }}><h3>{digest.title}</h3>
            <span className={`badge ${digest.source}`}>{digest.source === "gemini" ? "Gemini" : hi ? "ऑफ़लाइन" : "Offline"}</span></div>
          {digest.lines.map((l) => <p key={l}>{l}</p>)}
        </div>
      )}
    </div>
  );

  return (
    <>
    {impact}
    <div className="card fadein">
      <div className="eyebrow">{t(lang, "thisWeek")} · {t(lang, "goal")} 50</div>
      <h2>{t(lang, "leaderboard")}</h2>
      <div className="tabs">
        <button className={scope === "institutions" ? "on" : ""} onClick={() => setScope("institutions")}>{t(lang, "institutions")}</button>
        <button className={scope === "users" ? "on" : ""} onClick={() => setScope("users")}>{t(lang, "users")}</button>
      </div>
      {error && <p className="error">{error}</p>}
      {!rows && !error && (
        <div aria-busy="true">{[0, 1, 2, 3].map((i) => <div key={i} className="skel row-skel" />)}</div>
      )}
      <ol className="list stagger">
        {rows?.map((r) => (
          <li key={r.id} className={mine(r) ? "mine" : undefined}>
            <div className="spread">
              <span className="who"><span className={r.rank <= 3 ? "rank top" : "rank"}>{r.rank}</span><strong>{r.name}</strong>
                {mine(r) && <span className="youtag">{t(lang, scope === "users" ? "you" : "yourTeam")}</span>}</span>
              <span className="pts"><b>{r.points_week}</b>{t(lang, "thisWeek")} · {r.points_total} {t(lang, "total")}</span>
            </div>
            <div className="bar" title={`${Math.round(r.progress * 100)}%`}>
              <div className="grow" style={{ width: `${Math.min(1, r.progress) * 100}%` }} />
            </div>
            <div className="muted" style={{ marginTop: 6, fontSize: "0.74rem" }}>
              {r.points_week} / {r.goal} {t(lang, "goal")} · {Math.round(r.progress * 100)}%
            </div>
          </li>
        ))}
      </ol>
    </div>
    </>
  );
}
