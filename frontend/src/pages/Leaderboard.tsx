// Points: what the campus has done so far, and the weekly ranking of departments and people.
import Tabs from "../components/Tabs";
import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Problem from "../components/Problem";
import { api, type Digest, type Lang, type LeaderRow, type Stats, type User } from "../api";

type Scope = "users" | "institutions";

export default function Leaderboard({ lang, user }: { lang: Lang; user: User | null }) {
  const [params, setParams] = useSearchParams();
  const scope: Scope = params.get("by") === "people" ? "users" : "institutions";
  const setScope = (next: Scope) => setParams(next === "users" ? { by: "people" } : {}, { replace: true });
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [error, setError] = useState("");
  const [stats, setStats] = useState<Stats | null>(null);
  const [digest, setDigest] = useState<Digest | null>(null);
  const hi = lang === "hi";

  useEffect(() => { api.stats().then(setStats).catch(() => undefined); }, []);
  useEffect(() => { api.digest(lang).then(setDigest).catch(() => undefined); }, [lang]);
  const load = useCallback(() => {
    let live = true;
    setRows(null);
    setError("");
    api.leaderboard(scope).then((r) => live && setRows(r)).catch((e: Error) => live && setError(e.message));
    return () => { live = false; };
  }, [scope]);
  useEffect(load, [load]);

  /** True for this person's own row, or their department's. */
  const mine = (r: LeaderRow) => !!user && r.id === (scope === "users" ? user.id : user.institution_id);
  const started = rows?.some((r) => r.points_total > 0);

  return (
    <>
      <div className="page two">
        <div>
          <h1>{hi ? "इस हफ़्ते के अंक" : "Points this week"}</h1>
          <p>{hi ? "जाँची हुई हर फ़ोटो पर अंक मिलते हैं। हर विभाग का लक्ष्य हफ़्ते में 50 है। गिनती सोमवार को फिर शुरू होती है।"
            : "Every checked photo earns points. Each department aims for 50 a week, and the count starts again on Monday."}</p>
          <Tabs label={hi ? "सूची" : "Ranking"}>
            <button aria-pressed={scope === "institutions"} onClick={() => setScope("institutions")}>{hi ? "विभाग" : "Departments"}</button>
            <button aria-pressed={scope === "users"} onClick={() => setScope("users")}>{hi ? "लोग" : "People"}</button>
          </Tabs>
          {error && <Problem text={error} lang={lang} onRetry={load} />}
          {!rows && !error && <div className="waitlist" aria-busy="true">{[0, 1, 2, 3, 4, 5].map((n) => <div key={n} className="skel card" />)}</div>}
          {rows && !started && <p>{hi ? "अभी किसी के अंक नहीं हैं। पहली फ़ोटो आपकी हो सकती है।" : "Nobody has points yet. The first photo could be yours."} <Link to="/act">{hi ? "फ़ोटो भेजें" : "Send a photo"}</Link></p>}
          <ol className="ranks">
            {rows?.map((r) => (
              <li key={r.id} className={mine(r) ? "mine" : undefined}>
                <span>{started ? r.rank : ""}</span>
                <strong>{r.name}{mine(r) && (hi ? " (आप)" : scope === "users" ? " (you)" : " (yours)")}</strong>
                <b>{r.points_week}</b>
                <i aria-hidden="true"><u style={{ width: `${r.progress * 100}%` }} /></i>
                <small>{hi ? `कुल ${r.points_total}` : `${r.points_total} in total`}</small>
              </li>
            ))}
          </ol>
        </div>
        <aside>
          <h2>{hi ? "अब तक" : "So far"}</h2>
          {!stats && <div aria-busy="true"><div className="skel card" /><div className="skel card" /></div>}
          {stats && (
            <dl className="facts">
              <div><dt>{hi ? "जाँची हुई फ़ोटो" : "Checked photos"}</dt><dd>{stats.actions.approved}</dd></div>
              <div><dt>{hi ? "साफ़ हुई जगहें" : "Spots cleaned"}</dt><dd>{stats.hotspots.cleaned}<small> / {stats.hotspots.reported}</small></dd></div>
              {stats.median_hours_to_clean !== null && <div><dt>{hi ? "सफ़ाई में आम समय" : "Usual time to clean"}</dt><dd>{stats.median_hours_to_clean}<small> h</small></dd></div>}
              <div><dt>{hi ? "इस हफ़्ते सक्रिय लोग" : "People active this week"}</dt><dd>{stats.active_this_week}</dd></div>
            </dl>
          )}
          {digest?.source === "gemini" && <><h3>{digest.title}</h3>{digest.lines.map((l) => <p key={l}>{l}</p>)}<p className="note">{hi ? "Gemini ने लिखा।" : "Written by Gemini."}</p></>}
        </aside>
      </div>
    </>
  );
}
