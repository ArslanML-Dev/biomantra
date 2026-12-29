// Staff page: photos to check, reports to follow until they are fixed, and (for admins) who is staff.
import HoldButton from "../components/HoldButton";
import Tabs from "../components/Tabs";
import Problem from "../components/Problem";
import { useToast } from "../components/Toast";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Capacitor } from "@capacitor/core";
import { Link, useSearchParams } from "react-router-dom";
import { dateTime, dayMonth } from "../air";
import { api, ApiError, PEOPLE_PAGE, uploadUrl, type Hotspot, type Log, type SystemNumbers, type ReportStep, type ReviewAdvice, type ReviewItem, type Role, type User } from "../api";
import { distance, metres, walkingOrder, walkLink, whereAmI, type Point } from "../near";
import { chosenPlace } from "../places";
import { KIND_NAMES, kindName, placeName, StepBar, stepOf, stepText } from "../components/ReportSteps";
import Sky from "../components/Sky";

const native = Capacitor.isNativePlatform(); // the owner sign-in needs the website's cookie

// COCO classes the AI check uses for each action type (highlighted in the detection list).
const LITTER = ["bottle", "cup", "bowl", "wine glass", "fork", "knife", "spoon"];
const KEY_CLASSES: Record<string, string[]> = {
  sapling: ["potted plant"], segregated_bin: LITTER, cleanup: LITTER, dumping_report: LITTER,
};

const TYPES: Record<string, string> = { sapling: "Sapling", segregated_bin: "Sorted waste", cleanup: "Clean-up", dumping_report: "Dumped waste" };
/** What a photo claims to show: "Bad water", or "Clean-up: Bad water" for the proof that it is solved. */
const claim = (item: ReviewItem): string => (!item.report_kind || item.report_kind === "waste" ? TYPES[item.action_type]
  : item.action_type === "cleanup" ? `Solved: ${KIND_NAMES[item.report_kind][0].toLowerCase()}` : KIND_NAMES[item.report_kind][0]);

/** Loads a list and reloads it after each change; shows the server's message when something is refused. */
function useList<T>(load: () => Promise<T[]>): { list: T[] | null; error: string; busy: boolean; retry: () => void; act: (job: Promise<unknown>) => void } {
  const [list, setList] = useState<T[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const reload = useCallback(() => load().then(setList), [load]);
  const fail = (e: Error) => setError(e.message);
  const retry = useCallback(() => { setError(""); reload().catch(fail); }, [reload]);
  useEffect(retry, [retry]);
  const act = (job: Promise<unknown>) => { setError(""); setBusy(true); job.then(reload).catch(fail).finally(() => setBusy(false)); };
  return { list, error, busy, retry, act };
}

/** What every list shows while loading, when empty and after an error. */
function ListState({ error, list, empty, retry }: { retry: () => void; error: string; list: unknown[] | null; empty: string }): ReactNode {
  if (error) return <Problem text={error} lang="en" onRetry={retry} />;
  if (!list) return <div className="skel" aria-busy="true" />;
  return list.length ? null : <p>{empty}</p>;
}

/** One photo the model was not sure about. */
function ReviewCard({ item, busy, chosen, onChoose, onDecide }: { item: ReviewItem; busy: boolean; chosen: boolean; onChoose: () => void; onDecide: (decision: "approve" | "reject") => void }) {
  const [advice, setAdvice] = useState<ReviewAdvice | "loading" | null>(null);
  const [error, setError] = useState("");
  /** Ask the AI review assistant (Gemini vision, or rules offline) for a second opinion. */
  const assist = () => {
    setAdvice("loading");
    api.assist(item.id).then(setAdvice).catch((e: Error) => { setError(e.message); setAdvice(null); });
  };
  return (
    <div className="item">
      <div className="spread"><label className="pickone"><input type="checkbox" checked={chosen} onChange={onChoose} aria-label={`Select ${claim(item)} from ${item.user_name}`} /><h3>{claim(item)}</h3></label><span className="note">{item.user_name}</span></div>
      {item.before_photo_url && <figure><img className="photo" src={uploadUrl(item.before_photo_url)} alt="Before" /><figcaption>Before</figcaption></figure>}
      <figure><img className="photo" src={uploadUrl(item.photo_url)} alt="Photo to check" loading="lazy" />{item.before_photo_url && <figcaption>After</figcaption>}</figure>
      {item.place && <p>{item.place}</p>}
      <p className="note">{item.confidence === null ? "Not checked by the model" : `Model confidence ${item.confidence.toFixed(2)}`}, {new Date(item.server_time).toLocaleString()}</p>
      <ul className="tags">
        {item.detections.map((d, i) => <li key={i} className={KEY_CLASSES[item.action_type]?.includes(d.name) ? "key" : ""}>{d.name} {d.conf.toFixed(2)}</li>)}
      </ul>
      {advice === "loading" && <p className="assist">Looking at the photo…</p>}
      {advice && advice !== "loading" && (
        <div className="assist">
          Suggests <b>{advice.suggestion}</b> ({advice.confidence} confidence, {advice.source === "gemini" ? "Gemini" : "simple rules"}): {advice.reason}
          {advice.red_flags.length > 0 && <div>Watch out for: {advice.red_flags.join(", ")}</div>}
        </div>
      )}
      {error && <p className="bad" role="alert">{error}</p>}
      <div className="row">
        <button className="btn" disabled={busy} onClick={() => onDecide("approve")}>Approve</button>
        <button className="btn quiet" disabled={busy} onClick={() => onDecide("reject")}>Reject</button>
        {!advice && <button className="plain" onClick={assist}>Second opinion</button>}
      </div>
    </div>
  );
}

function Photos() {
  const { list, error, busy, retry, act } = useList(api.reviewQueue);
  const [chosen, setChosen] = useState<number[]>([]);
  const toast = useToast();
  const here = (list ?? []).map((item) => item.id), picked = chosen.filter((id) => here.includes(id));
  /** One after another; the ones already decided stay decided if a later one fails. */
  const decideAll = async (decision: "approve" | "reject") => {
    let done = 0;
    try { for (const id of picked) { await api.review(id, decision); done++; } } finally {
      setChosen([]);
      if (done) toast(`${done} ${done === 1 ? "photo" : "photos"} ${decision === "approve" ? "approved" : "rejected"}`, "good");
    }
  };
  return (
    <>
      <ListState error={error} list={list} retry={retry} empty="Nothing is waiting to be checked." />
      {here.length > 1 && (
        <div className="row bulk">
          <label className="pickone"><input type="checkbox" checked={picked.length === here.length} onChange={(e) => setChosen(e.target.checked ? here : [])} />{picked.length ? `${picked.length} selected` : "Select all"}</label>
          {picked.length > 0 && <><button className="btn" disabled={busy} onClick={() => act(decideAll("approve"))}>Approve selected</button>
            <HoldButton disabled={busy} hint="Hold to reject every selected photo." onDone={() => act(decideAll("reject"))}>Reject selected</HoldButton></>}
        </div>
      )}
      <div className="reviewgrid">{list?.map((item) => <ReviewCard key={item.id} item={item} busy={busy} chosen={picked.includes(item.id)} onChoose={() => setChosen((all) => (all.includes(item.id) ? all.filter((id) => id !== item.id) : [...all, item.id]))} onDecide={(d) => act(api.review(item.id, d))} />)}</div>
    </>
  );
}

/** Plan, move or call off a clean-up day that anyone can join. */
function DriveForm({ spot, onDrive }: { spot: Hotspot; onDrive: (plan: { starts_at?: string; note?: string }) => void }) {
  const drive = spot.drive;
  const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16); // what a date field wants
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const field = new FormData(e.currentTarget);
    onDrive({ starts_at: new Date(String(field.get("at"))).toISOString(), note: String(field.get("note")) });
  };
  return (
    <details key={drive?.starts_at}>
      <summary>{drive ? `Clean-up day ${dateTime(drive.starts_at, "en")}, ${drive.going} coming` : "Plan a clean-up day"}</summary>
      <form onSubmit={save}>
        <label>Day and time<input type="datetime-local" name="at" required min={local(new Date())} defaultValue={drive ? local(new Date(drive.starts_at)) : ""} /></label>
        <label>What people should know<input name="note" maxLength={120} defaultValue={drive?.note ?? ""} placeholder="For example, gloves are provided" /></label>
        <div className="row"><button className="btn quiet">{drive ? "Save" : "Announce it"}</button>
          {drive && <button type="button" className="plain" onClick={() => onDrive({})}>Call it off</button>}</div>
      </form>
    </details>
  );
}

/** One report with the next step to take. */
function ReportCard({ spot, onMove, onDrive }: { spot: Hotspot; onMove: (change: ReportStep) => void; onDrive: (plan: { starts_at?: string; note?: string }) => void }) {
  const assign = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const field = new FormData(e.currentTarget);
    onMove({ step: "assign", team: String(field.get("team")), days: Number(field.get("days")), place: String(field.get("place")) });
  };
  const late = isLate(spot);
  return (
    <div className="item">
      <div className="spread"><h3>{placeName(spot, "en")}</h3><span className={spot.open ? "bad" : "good"}>{late ? "Late" : stepText(spot, "en")}</span></div>
      <p className="note">{kindName(spot, "en")}</p>
      <StepBar done={stepOf(spot)} />
      {spot.photo_url && <img className="photo" src={uploadUrl(spot.photo_url)} alt="Photo sent with the report" loading="lazy" />}
      <p className="note">Reported {dayMonth(spot.created_at, "en")}{spot.assigned_to && `. ${spot.assigned_to}${spot.due_at ? `, due ${dayMonth(spot.due_at, "en")}` : ""}`}</p>
      {(spot.seen > 0 || spot.dirty_again > 0) && <p><b>{spot.open ? `${spot.seen + 1} people reported it` : `${spot.dirty_again} ${spot.dirty_again === 1 ? "person says" : "people say"} it is dirty again`}</b></p>}
      {spot.typed_place && <p className="note">The sender wrote: {spot.typed_place}</p>}
      {spot.open && !spot.fixed_at && (
        <form onSubmit={assign} key={spot.assigned_at}>
          <label>Public place name<input name="place" maxLength={60} defaultValue={spot.place ?? spot.typed_place ?? ""} /></label>
          <div className="pairform">
            <label>Who will clean it<input name="team" required maxLength={60} defaultValue={spot.assigned_to ?? ""} /></label>
            <label>Days<input name="days" type="number" required min={1} max={60} defaultValue={3} /></label>
          </div>
          <div className="row">
            <button className={spot.assigned_to ? "btn quiet" : "btn"}>{spot.assigned_to ? "Change" : "Assign"}</button>
            {spot.assigned_to && <button type="button" className="btn" onClick={() => onMove({ step: "fixed" })}>Mark as fixed</button>}
          </div>
        </form>
      )}
      {spot.open && <DriveForm spot={spot} onDrive={onDrive} />}
      {spot.open && spot.fixed_at && <p>Fixed. It closes when someone sends a proof photo from the spot.</p>}
      <div className="row">
        {spot.open && spot.fixed_at && <Link className="btn" to={`/act?report=${spot.id}`}>Send proof photo</Link>}
        {(!spot.open || spot.fixed_at) && <button className="plain" onClick={() => onMove({ step: "reopen" })}>Reopen</button>}
        <HoldButton hint="Hold to take it down. Its points are removed too." onDone={() => onMove({ step: "remove" })}>Take down</HoldButton>
      </div>
    </div>
  );
}

const isLate = (s: Hotspot) => !!(s.open && !s.fixed_at && s.due_at && new Date(s.due_at) < new Date());
const daysOpen = (s: Hotspot) => Math.floor((Date.now() - new Date(s.created_at).getTime()) / 86400000);

/** How soon a report needs someone: late first, then dirty again, then anything but waste, then by people and days waiting. */
const urgency = (s: Hotspot): number =>
  !s.open ? s.dirty_again * 40 - 1000 * Number(!s.dirty_again) : (isLate(s) ? 100 : 0) + (s.assigned_to ? 0 : 30) + ((s.kind ?? "waste") === "waste" ? 0 : 25) + s.seen * 10 + Math.min(30, daysOpen(s)) - (s.fixed_at ? 60 : 0);

const VIEWS: { key: string; name: string; has: (s: Hotspot) => boolean }[] = [
  { key: "new", name: "Need a team", has: (s) => s.open && !s.assigned_to },
  { key: "late", name: "Late", has: isLate },
  { key: "proof", name: "Waiting for proof", has: (s) => s.open && !!s.fixed_at },
  { key: "again", name: "Dirty again", has: (s) => !s.open && s.dirty_again > 0 },
  { key: "open", name: "All open", has: (s) => s.open },
  { key: "all", name: "Everything", has: () => true },
];
const MOST_STOPS = 10; // Google Maps takes nine stops on the way plus the last one

/** The open spots in walking order, with directions on the phone. */
function Round({ spots }: { spots: Hotspot[] }) {
  const [stops, setStops] = useState<Hotspot[] | null>(null);
  const [from, setFrom] = useState<Point>(chosenPlace);
  const plan = async () => {
    const start = await whereAmI().catch(chosenPlace); // without location, start at the place chosen on the site
    setFrom(start);
    setStops(walkingOrder([...spots].sort((a, b) => urgency(b) - urgency(a)).slice(0, MOST_STOPS), start));
  };
  if (!stops) return <button className="btn quiet" onClick={() => void plan()}>Plan a walking round</button>;
  let at: Point = from, sum = 0;
  const legs = stops.map((s) => { const leg = metres(at, s); at = s; sum += leg; return leg; });
  return (
    <section className="round">
      <div className="spread"><h3>{stops.length} {stops.length === 1 ? "stop" : "stops"}, about {distance(sum)} in a straight line</h3><button className="plain" onClick={() => setStops(null)}>Close</button></div>
      <ol>{stops.map((s, i) => <li key={s.id}><b>{i + 1}</b><span><strong>{placeName(s, "en")}</strong><small>{distance(legs[i])}{i ? " further" : " away"}. {s.assigned_to ?? "No team yet"}{isLate(s) && ", late"}</small></span></li>)}</ol>
      <a className="btn" target="_blank" rel="noreferrer" href={walkLink(stops)}>Open walking directions</a>
    </section>
  );
}

function StaffReports() {
  const { list, error, retry, act } = useList(api.staffReports);
  const [view, setView] = useState("");
  const all = list ?? [];
  const chosen = VIEWS.find((v) => v.key === view) ?? VIEWS.find((v) => all.some(v.has)) ?? VIEWS[5];
  const sorted = all.filter(chosen.has).sort((a, b) => urgency(b) - urgency(a) || a.id - b.id);
  const toClean = all.filter((s) => s.open && !s.fixed_at);
  return (
    <>
      <ListState error={error} list={list} retry={retry} empty="No reports yet. When someone sends one, the most urgent will be at the top here." />
      {all.length > 0 && (
        <>
          <div className="tiles" role="group" aria-label="Show">
            {VIEWS.map((v) => <button key={v.key} aria-pressed={v === chosen} onClick={() => setView(v.key)}><b>{all.filter(v.has).length}</b>{v.name}</button>)}
          </div>
          {toClean.length > 0 && <Round spots={toClean} />}
          {sorted.length === 0 && <p className="blank">Nothing here right now.</p>}
          <div className="reviewgrid">{sorted.map((s) => <ReportCard key={s.id} spot={s} onMove={(change) => act(api.moveReport(s.id, change))} onDrive={(plan) => act(api.planDrive(s.id, plan))} />)}</div>
        </>
      )}
    </>
  );
}

function People() {
  const toast = useToast();
  const [words, setWords] = useState("");
  const [q, setQ] = useState("");
  const [pages, setPages] = useState(1);
  useEffect(() => { const id = setTimeout(() => { setQ(words.trim()); setPages(1); }, 300); return () => clearTimeout(id); }, [words]);
  /** Every page opened so far, so a change keeps the person's place in the list. */
  const load = useCallback(async () => {
    const all: User[] = [];
    for (let n = 0; n < pages; n++) {
      const next = await api.people(q, all.at(-1)?.username);
      all.push(...next);
      if (next.length < PEOPLE_PAGE) break;
    }
    return all;
  }, [q, pages]);
  const { list, error, busy, retry, act } = useList(load);
  const [code, setCode] = useState<{ id: number; code: string } | null>(null);
  /** A link that works once, for 24 hours. The part after # never reaches a server. */
  const newCode = (p: User) => act(api.changePerson(p.id, { new_code: true }).then((r) => {
    if (r.recovery_code) setCode({ id: p.id, code: `https://biomantra.vercel.app/account#reset=${p.username}:${r.recovery_code}` });
  }));
  const copy = (link: string) => navigator.clipboard.writeText(link).then(() => toast("Link copied")).catch(() => undefined);
  return (
    <>
      <p className="note">Staff can check photos and move reports. Admins can also change this list.</p>
      <label>Find a person<input type="search" value={words} maxLength={40} onChange={(e) => setWords(e.target.value)} placeholder="Name or username" /></label>
      <ListState error={error} list={list} retry={retry} empty={q ? "Nobody by that name." : "Nobody has an account yet."} />
      <div className="tablewrap">
        <table>
          <tbody>
            {list?.map((p) => (
              <tr key={p.id}>
                <td><strong>{p.name}</strong><br /><span className="note">{p.username}, {p.institution}</span></td>
                <td><select aria-label={`Role of ${p.username}`} value={p.role} onChange={(e) => act(api.changePerson(p.id, { role: e.target.value as Role }))}>
                  <option value="member">Member</option><option value="staff">Staff</option><option value="admin">Admin</option></select></td>
                <td>{code?.id === p.id
                  ? <><span className="note" style={{ overflowWrap: "anywhere" }}>{code.code}</span><br />
                    <button className="plain" onClick={() => void copy(code.code)}>Copy link</button><br />
                    <span className="note">Works once, for 24 hours. Send it only to {p.name}.</span></>
                  : <button className="plain" onClick={() => newCode(p)}>Make a password reset link</button>}
                  {p.two_factor && <><br /><button className="plain" onClick={() => act(api.changePerson(p.id, { two_factor_off: true }))}>Turn off two factor login</button></>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {list && list.length === pages * PEOPLE_PAGE && <button className="btn quiet" disabled={busy} onClick={() => setPages(pages + 1)}>Show more</button>}
    </>
  );
}

const EVENTS: Record<string, string> = {
  sign_up: "Made an account", sign_in: "Signed in", password_reset: "Set a new password", devices_signed_out: "Signed out other devices", account_deleted: "Deleted an account",
  owner_sign_in: "Owner signed in", two_factor_on: "Turned on two factor login", two_factor_off: "Turned off two factor login",
};

/** Who did what, newest first. Each line is sealed with the one before it, so an edited line shows up. */
function Activity() {
  const [log, setLog] = useState<Log | null>(null);
  const [error, setError] = useState("");
  const [end, setEnd] = useState(false);
  const load = useCallback((before?: number) => {
    setError("");
    api.log(before).then((next) => { setLog((old) => (before && old ? { ...old, entries: [...old.entries, ...next.entries] } : next)); setEnd(!next.entries.length); }).catch((e: Error) => setError(e.message));
  }, []);
  useEffect(() => load(), [load]);
  return (
    <>
      {log && <p className={log.broken_at ? "bad" : "note"}>{log.broken_at ? `Line ${log.broken_at} was changed or removed outside the app.` : "Every line is in place. Nothing was changed afterwards."}</p>}
      <ListState error={error} list={log?.entries ?? null} retry={() => load()} empty="Nothing has happened yet." />
      <ul className="rows log">
        {log?.entries.map((e) => <li key={e.id}><strong>{EVENTS[e.event] ?? e.event.replaceAll("_", " ")}</strong><span className="note">{dateTime(e.at, "en")}</span><small>{[e.who, e.target].filter(Boolean).join(", ")}</small></li>)}
      </ul>
      {!!log?.entries.length && !end && <button className="btn quiet" onClick={() => load(log.entries.at(-1)?.id)}>Show earlier</button>}
    </>
  );
}

/** How fast the server answers, counted since it last started. */
function System() {
  const [now, setNow] = useState<SystemNumbers | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(() => { setError(""); api.system().then(setNow).catch((e: Error) => setError(e.message)); }, []);
  useEffect(load, [load]);
  if (error) return <Problem text={error} lang="en" onRetry={load} />;
  if (!now) return <div className="skel" aria-busy="true" />;
  return (
    <>
      <p>Running for {now.up_minutes} minutes. Shared cache: {now.cache === "redis" ? "on" : "off, using this server's memory"}. {now.resting.length ? `Not answering right now: ${now.resting.join(", ")}.` : "Every outside service is answering."}</p>
      <div className="tablewrap"><table>
        <thead><tr><th>Address</th><th>Requests</th><th>Usual</th><th>Slowest 5%</th><th>Errors</th></tr></thead>
        <tbody>{now.routes.map((r) => <tr key={r.name}><td>{r.name}</td><td>{r.count}</td><td>{Math.round(r.p50)} ms</td><td>{Math.round(r.p95)} ms</td><td>{r.errors}</td></tr>)}</tbody>
      </table></div>
      <button className="plain" onClick={load}>Refresh</button>
    </>
  );
}

const TABS = { photos: "Photos to check", reports: "Reports", people: "People", log: "Activity", system: "System" } as const;
const FOR_ADMINS = ["people", "log", "system"];
const BODIES: Record<keyof typeof TABS, () => ReactNode> = { photos: () => <Photos />, reports: () => <StaffReports />, people: () => <People />, log: () => <Activity />, system: () => <System /> };

export default function Admin() {
  const [me, setMe] = useState<{ name: string; role: Role } | null | undefined>(undefined); // undefined = still asking
  const [params, setParams] = useSearchParams();
  const setTab = (next: keyof typeof TABS) => setParams(next === "photos" ? {} : { tab: next }, { replace: true });
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const load = useCallback(() => {
    api.whoami().then(setMe).catch((e: Error) => {
      setMe(null);
      if (!(e instanceof ApiError && [401, 403].includes(e.status))) setError(e.message); // these only mean "not staff yet"
    });
  }, []);
  useEffect(load, [load]);

  /** Swap the owner's token for a session cookie; the token itself is not kept in the browser. */
  const signIn = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    try { await api.adminLogin(draft); setDraft(""); load(); } catch (err) { setError((err as Error).message); }
  };

  if (me === undefined) return <><Sky title="Staff" /><div className="page" aria-busy="true"><div className="skel big" /><div className="skel" /></div></>;
  if (!me) {
    return (
      <>
      <Sky title="Staff"><p>Staff use their normal account. An admin has to give it staff access first.</p></Sky>
      <form className="page narrow" onSubmit={(e) => void signIn(e)}>
        <div className="row"><Link className="btn" to="/account">Go to your account</Link></div>
        {error && <Problem text={error} lang="en" onRetry={load} />}
        {!native && <details>
        <summary>I am the owner</summary>
        <label>Owner access token
          <input type="password" autoComplete="off" required value={draft} onChange={(e) => setDraft(e.target.value)} /></label>
        <div className="row"><button className="btn quiet">Sign in as owner</button></div>
        </details>}
      </form>
      </>
    );
  }
  const tabs = (Object.keys(TABS) as (keyof typeof TABS)[]).filter((k) => !FOR_ADMINS.includes(k) || me.role === "admin");
  const tab = tabs.find((k) => k === params.get("tab")) ?? "photos";
  return (
    <>
      <Sky title="Staff">
        <div className="row">
          <span>{me.name}</span>
          {me.name === "Owner" && <button className="plain" onClick={() => void api.adminLogout().then(() => { setTab("photos"); load(); })}>Sign out</button>}
        </div>
      </Sky>
    <div className="page">
      <Tabs label="Staff work">
        {tabs.map((k) => (
          <button key={k} aria-pressed={tab === k} onClick={() => setTab(k)}>{TABS[k]}</button>
        ))}
      </Tabs>
      <div className="staffbody">{BODIES[tab]()}</div>
    </div>
    </>
  );
}
