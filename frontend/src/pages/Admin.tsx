// Staff review: sign in once (the server keeps you signed in with a cookie), then approve/reject the queue.
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, ApiError, uploadUrl, type ReviewAdvice, type ReviewItem } from "../api";

// COCO classes the AI check uses for each action type (highlighted in the detection list).
const LITTER = ["bottle", "cup", "bowl", "wine glass", "fork", "knife", "spoon"];
const KEY_CLASSES: Record<string, string[]> = {
  sapling: ["potted plant"], segregated_bin: LITTER, cleanup: LITTER, dumping_report: LITTER,
};

export default function Admin() {
  const [signedIn, setSignedIn] = useState<boolean | null>(null); // null = still asking the server
  const [draft, setDraft] = useState("");
  const [reviewer, setReviewer] = useState("coordinator");
  const [queue, setQueue] = useState<ReviewItem[] | null>(null);
  const [error, setError] = useState("");
  const [advice, setAdvice] = useState<Record<number, ReviewAdvice | "loading">>({});

  /** Ask the AI review assistant (Gemini vision, or rules offline) for a second opinion on one item. */
  const assist = async (id: number) => {
    setAdvice((a) => ({ ...a, [id]: "loading" }));
    try { const r = await api.assist(id); setAdvice((a) => ({ ...a, [id]: r })); }
    catch (e) { setError((e as Error).message); setAdvice((a) => { const { [id]: _, ...rest } = a; return rest; }); }
  };

  const load = useCallback(() => {
    setError("");
    api.reviewQueue().then((q) => { setQueue(q); setSignedIn(true); }).catch((e: Error) => {
      setSignedIn(false);
      if (!(e instanceof ApiError && e.status === 401)) setError(e.message); // 401 only means "not signed in yet"
    });
  }, []);

  useEffect(load, [load]);

  /** Approve or reject one action, then reload the queue. */
  const decide = async (id: number, decision: "approve" | "reject") => {
    try { await api.review(id, decision, reviewer); load(); } catch (e) { setError((e as Error).message); }
  };

  /** Swap the token for a session cookie; the token itself is not kept in the browser. */
  const signIn = async (e: FormEvent) => {
    e.preventDefault();
    try { await api.adminLogin(draft); setDraft(""); load(); } catch (err) { setError((err as Error).message); }
  };

  /** End the session on this browser. */
  const signOut = async () => {
    try { await api.adminLogout(); setQueue(null); setSignedIn(false); } catch (e) { setError((e as Error).message); }
  };

  if (signedIn === null) return <div className="page" aria-busy="true"><div className="skel big" /><div className="skel" /></div>;
  if (!signedIn) {
    return (
      <form className="page narrow" onSubmit={signIn}>
        <h1>Staff sign-in</h1>
        <p className="note">For campus reviewers only.</p>
        {error && <p className="bad" role="alert">{error}</p>}
        <p><input type="password" autoComplete="current-password" required aria-label="Access token" placeholder="Access token"
          value={draft} onChange={(e) => setDraft(e.target.value)} /></p>
        <div className="row">
          <button className="btn" type="submit">Sign in</button>
          {error && <button className="btn quiet" type="button" onClick={load}>Try again</button>}
        </div>
      </form>
    );
  }

  return (
    <div className="page">
      <div className="adminhead">
        <h1>{queue?.length ?? "…"} waiting for a check</h1>
        <div className="row">
          <input value={reviewer} onChange={(e) => setReviewer(e.target.value)} aria-label="Reviewer name" placeholder="Reviewer name" />
          <button className="btn quiet" onClick={load}>Refresh</button>
          <button className="btn quiet" onClick={signOut}>Sign out</button>
        </div>
      </div>
      {error && <p className="bad">{error}</p>}
      {queue?.length === 0 && <p className="note">Nothing waiting for review.</p>}
      <div className="reviewgrid">
        {queue?.map((item) => (
          <div className="item" key={item.id}>
            <div className="spread"><strong>#{item.id} {item.action_type}</strong><span className="note">{item.user_name}</span></div>
            {item.before_photo_url && <><div className="note">Before</div><img className="photo" src={uploadUrl(item.before_photo_url)} alt="before" /></>}
            {item.before_photo_url && <div className="note">After</div>}
            <img className="photo" src={uploadUrl(item.photo_url)} alt="submitted" />
            <p className="note">AI confidence <strong>{item.confidence?.toFixed(2)}</strong>, {new Date(item.server_time).toLocaleString()}</p>
            <ul className="tags">
              {item.detections.map((d, i) => (
                <li key={i} className={KEY_CLASSES[item.action_type]?.includes(d.name) ? "key" : ""}>{d.name} {d.conf.toFixed(2)}</li>
              ))}
            </ul>
            {advice[item.id] === "loading" && <div className="assist">Looking at the photo…</div>}
            {advice[item.id] && advice[item.id] !== "loading" && (() => {
              const a = advice[item.id] as ReviewAdvice;
              return (
                <div className="assist">
                  AI suggests <b>{a.suggestion}</b> ({a.confidence} confidence, {a.source === "gemini" ? "Gemini vision" : "offline rules"}): {a.reason}
                  {a.red_flags.length > 0 && <div>Red flags: {a.red_flags.join(", ")}</div>}
                </div>
              );
            })()}
            <div className="row">
              {!advice[item.id] && <button className="btn quiet" onClick={() => assist(item.id)}>AI second opinion</button>}
              <button className="btn" onClick={() => decide(item.id, "approve")}>Approve</button>
              <button className="btn quiet" onClick={() => decide(item.id, "reject")}>Reject</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
