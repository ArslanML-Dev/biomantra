// Community: one tree for everyone, four ways to add a leaf and what each gives you and the place, clean-up days, and the weekly standings.
import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, type ActionType, type Digest, type Hotspot, type Lang, type LeaderRow, type MyAction, type Stats, type User } from "../api";
import { dateTime } from "../air";
import Problem from "../components/Problem";
import { placeName } from "../components/ReportSteps";
import Sky from "../components/Sky";
import Tabs from "../components/Tabs";
import Tree, { LEAVES } from "../components/Tree";
import { ArrowIcon, CheckIcon } from "../icons";

type Scope = "users" | "institutions";
type Words = [string, string]; // English, Hindi

const WAYS: { type: ActionType; to: string; points: number; name: Words; you: Words; place: Words }[] = [
  { type: "sapling", to: "/act?do=sapling", points: 4, name: ["Plant a sapling", "पौधा लगाएँ"],
    you: ["Shade on a path you use, once it has grown.", "बड़ा होने पर आपके रास्ते में छाँव।"],
    place: ["Cooler ground, soil that holds, and somewhere for birds.", "ठंडी ज़मीन, थमी हुई मिट्टी और चिड़ियों का ठिकाना।"] },
  { type: "cleanup", to: "/act?do=cleanup", points: 5, name: ["Clean a spot", "एक जगह साफ़ करें"],
    you: ["A corner you can sit or play in again.", "एक कोना जहाँ आप फिर बैठ या खेल सकें।"],
    place: ["Less waste to block drains or be burned.", "नाली रोकने या जलने के लिए कम कचरा।"] },
  { type: "segregated_bin", to: "/act?do=segregated_bin", points: 2, name: ["Sort your waste", "कचरा अलग करें"],
    you: ["A dry bin that doesn't smell.", "सूखा कूड़ेदान, जिससे बदबू नहीं आती।"],
    place: ["Dry waste can be recycled and wet waste turned into compost.", "सूखा कचरा फिर काम आता है और गीले से खाद बनती है।"] },
  { type: "dumping_report", to: "/act", points: 2, name: ["Report a problem", "समस्या बताएँ"],
    you: ["Smoke, bad water or a blocked drain near you is followed until it is solved.", "आपके पास का धुआँ, गंदा पानी या बंद नाली ठीक होने तक पीछा होता है।"],
    place: ["It stays on a public list until a photo proves it is fixed.", "जब तक फ़ोटो से साबित न हो कि ठीक हुआ, सबको दिखती रहती है।"] },
];

/** Monday 00:00 in India, when the week's count starts again. */
function weekStart(): number {
  const shift = 5.5 * 3600000, day = 86400000, today = Math.floor((Date.now() + shift) / day);
  return (today - ((today + 3) % 7)) * day - shift; // 1 Jan 1970 was a Thursday
}

export default function Community({ lang, user }: { lang: Lang; user: User | null }) {
  const [params, setParams] = useSearchParams();
  const scope: Scope = params.get("by") === "people" ? "users" : "institutions";
  const setScope = (next: Scope) => setParams(next === "users" ? { by: "people" } : {}, { replace: true, preventScrollReset: true });
  const [rows, setRows] = useState<LeaderRow[] | null>(null);
  const [error, setError] = useState("");
  const [stats, setStats] = useState<Stats | null>(null);
  const [digest, setDigest] = useState<Digest | null>(null);
  const [spots, setSpots] = useState<Hotspot[]>([]);
  const [sent, setSent] = useState<MyAction[]>([]); // this person's photos of this week
  const hi = lang === "hi", i = hi ? 1 : 0;

  useEffect(() => { api.stats().then(setStats).catch(() => undefined); api.hotspots().then(setSpots).catch(() => undefined); }, []);
  useEffect(() => { api.digest(lang).then(setDigest).catch(() => undefined); }, [lang]);
  useEffect(() => {
    if (!user) { setSent([]); return; }
    const since = weekStart();
    api.myActions().then((all) => setSent(all.filter((a) => a.status !== "rejected" && new Date(a.server_time).getTime() >= since))).catch(() => undefined);
  }, [user]);
  const load = useCallback(() => {
    let live = true;
    setRows(null);
    setError("");
    api.leaderboard(scope).then((r) => live && setRows(r)).catch((e: Error) => live && setError(e.message));
    return () => { live = false; };
  }, [scope]);
  useEffect(load, [load]);

  /** True for this person's own row, or their state's. */
  const mine = (r: LeaderRow) => !!user && r.id === (scope === "users" ? user.id : user.institution_id);
  const started = rows?.some((r) => r.points_total > 0);
  const leaves = stats?.actions.approved ?? 0, drives = spots.filter((s) => s.open && s.drive);
  const title = leaves ? (hi ? `हमारे पेड़ पर ${leaves} पत्ते` : `Our tree has ${leaves} ${leaves === 1 ? "leaf" : "leaves"}`) : hi ? "इस पेड़ को पत्ते हम देंगे" : "This tree gets its leaves from us";

  return (
    <>
      <Sky title={title} art={<Tree counts={stats?.approved_by_type ?? {}} lang={lang} />}>
        <p>{hi ? "अपनी जगह के लिए किया हर काम, जाँच के बाद, यहाँ एक पत्ता बनता है।" : "Each thing someone does for this place becomes a leaf here, once the photo is checked."}
          {stats && !leaves && (hi ? " अभी एक भी नहीं है। पहला आपका हो सकता है।" : " There are none yet, so the first can be yours.")}</p>
        <div className="row"><Link className="btn" to="/act">{hi ? "एक पत्ता जोड़ें" : "Add a leaf"}</Link></div>
        {leaves > 0 && <ul className="kinds">{LEAVES.map((k) => <li key={k.type}><i style={{ background: k.colour }} />{stats!.approved_by_type[k.type] ?? 0} {k.name[i].toLowerCase()}</li>)}</ul>}
      </Sky>

      <section className="band wrap">
        <h2>{hi ? "पत्ता जोड़ने के चार तरीक़े" : "Four ways to add a leaf"}</h2>
        <p>{user ? (hi ? `इस हफ़्ते आपने ${WAYS.filter((w) => sent.some((a) => a.action_type === w.type)).length} किए। सोमवार को गिनती फिर शुरू होती है।` : `You have done ${WAYS.filter((w) => sent.some((a) => a.action_type === w.type)).length} of them this week. The count starts again on Monday.`)
          : hi ? "चारों को एक हफ़्ते में करके देखें।" : "Try all four in one week."}</p>
        <ol className="ways">
          {WAYS.map((w) => {
            const done = sent.some((a) => a.action_type === w.type);
            return (
              <li key={w.type} className={done ? "done" : undefined}>
                <Link to={w.to}><strong>{w.name[i]}</strong><span>{done ? <><CheckIcon />{hi ? "इस हफ़्ते किया" : "Done this week"}</> : <>{w.points} {hi ? "अंक" : "points"}<ArrowIcon /></>}</span></Link>
                <p><b>{hi ? "आपको" : "For you"}</b>{w.you[i]}</p>
                <p><b>{hi ? "जगह को" : "For the place"}</b>{w.place[i]}</p>
              </li>
            );
          })}
        </ol>
      </section>

      {drives.length > 0 && (
        <section className="band wrap">
          <h2>{hi ? "साथ मिलकर सफ़ाई" : "Clean-up days to join"}</h2>
          <ul className="rows">{drives.map((s) => (
            <li key={s.id}><Link to={`/reports?id=${s.id}`}><strong>{placeName(s, lang)}</strong><span>{hi ? `${s.drive!.going} लोग आ रहे हैं` : `${s.drive!.going} going`}</span><small>{dateTime(s.drive!.starts_at, lang)}{s.drive!.note && `. ${s.drive!.note}`}</small></Link></li>))}</ul>
        </section>
      )}

      <div className="page two">
        <div>
          <h2>{hi ? "इस हफ़्ते के अंक" : "Points this week"}</h2>
          <p>{hi ? "हर राज्य का लक्ष्य हफ़्ते में 50 अंक है।" : "Each state aims for 50 points a week."}</p>
          <Tabs label={hi ? "सूची" : "Ranking"}>
            <button aria-pressed={scope === "institutions"} onClick={() => setScope("institutions")}>{hi ? "राज्य" : "States"}</button>
            <button aria-pressed={scope === "users"} onClick={() => setScope("users")}>{hi ? "लोग" : "People"}</button>
          </Tabs>
          {error && <Problem text={error} lang={lang} onRetry={load} />}
          {!rows && !error && <div className="waitlist" aria-busy="true">{[0, 1, 2, 3, 4, 5].map((n) => <div key={n} className="skel card" />)}</div>}
          {rows && !started && <p>{hi ? "अभी किसी के अंक नहीं हैं। पहली फ़ोटो आपकी हो सकती है।" : "Nobody has points yet. The first photo could be yours."} <Link to="/act">{hi ? "फ़ोटो भेजें" : "Send a photo"}</Link></p>}
          <ol className="ranks">
            {rows?.filter((r) => r.points_total > 0 || mine(r)).map((r) => (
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
          {leaves > 0 && digest?.source === "gemini" && <><h3>{digest.title}</h3>{digest.lines.map((l) => <p key={l}>{l}</p>)}<p className="note">{hi ? "Gemini ने लिखा।" : "Written by Gemini."}</p></>}
        </aside>
      </div>
    </>
  );
}
