// Leaderboard: Users / Institutions tabs, ranked list and weekly goal progress bars.
import { useEffect, useState } from "react";
import { api, type Lang, type LeaderRow, type User } from "../api";
import { t } from "../i18n";

type Scope = "users" | "institutions";

export default function Leaderboard({ lang, user }: { lang: Lang; user: User | null }) {
  const [scope, setScope] = useState<Scope>("institutions");
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    setRows(null);
    setError("");
    api.leaderboard(scope).then(setRows).catch((e: Error) => setError(e.message));
  }, [scope]);

  /** True for the signed-in user's own row (or their institution on the institutions tab). */
  const mine = (r: LeaderRow) => !!user && (scope === "users" ? r.id === user.id : r.id === user.institution_id);

  return (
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
  );
}
