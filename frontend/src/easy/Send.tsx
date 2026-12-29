// Send one live photo without reading or typing: choose a sign (instead of a name and password), press the camera, hear what happened.
import { useEffect, useRef, useState } from "react";
import { api, ApiError, type ActionResult, type ActionType, type Lang, type ReportKind, type User } from "../api";
import WebCamera, { native, nativePhoto } from "../components/WebCamera";
import { CameraIcon } from "../icons";
import { sendPhoto, type Step } from "../send";
import { count } from "../track";
import Picture, { type PictureName } from "./pictures";
import { NAMES, type Key } from "./words";

const SIGNS = ["mango", "kite", "fish", "butterfly", "pot", "marigold"] as const;
export type Sign = (typeof SIGNS)[number];
const SIGN_KEY = "sign";
export const mySign = (): Sign | null => SIGNS.find((s) => s === localStorage.getItem(SIGN_KEY)) ?? null;
const EVERYONE = "Villages and neighbours"; // the group for people who are not from a department (backend/app/db.py)

/** Letters and numbers nobody could guess. */
const secret = (bytes: number) => Array.from(crypto.getRandomValues(new Uint8Array(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");

/** Make an account from a sign. This phone stays signed in; there is nothing to remember. */
async function joinWith(sign: Sign, hi: boolean): Promise<User> {
  const { institutions } = await api.meta();
  const { user } = await api.register({ username: `${sign}_${secret(5)}`, password: secret(16), name: `${NAMES[sign][hi ? 1 : 0]} ${1000 + crypto.getRandomValues(new Uint16Array(1))[0] % 9000}`,
    institution_id: (institutions.find((x) => x.name === EVERYONE) ?? institutions[0]).id });
  localStorage.setItem(SIGN_KEY, sign);
  return user;
}

/** What to show and say about the server's answer. */
function answerOf(r: ActionResult): { picture: PictureName; key: Key; ok: boolean } {
  if (r.status === "approved") return { picture: "yes", key: "approved", ok: true };
  if (r.status === "needs_review") return { picture: "eyes", key: "needs_review", ok: true };
  if (r.reasons.some((x) => /outside the allowed area/.test(x))) return { picture: "far", key: "far", ok: false };
  if (r.reasons.some((x) => /already submitted/.test(x))) return { picture: "retake", key: "again", ok: false };
  return { picture: "retake", key: "rejected", ok: false };
}

export type Deed = { type: ActionType; kind?: ReportKind; name: PictureName & Key };
type Props = { lang: Lang; deed: Deed; user: User | null; onUser: (u: User | null) => void; onTell: (keys: Key[]) => void; onDone: () => void };

export default function Send({ lang, deed, user, onUser, onTell, onDone }: Props) {
  const hi = lang === "hi", i = hi ? 1 : 0;
  const [camera, setCamera] = useState(false);
  const [before, setBefore] = useState<Blob | null>(null);
  const [joining, setJoining] = useState<Sign | null>(null);
  const [step, setStep] = useState<Step | null>(null);
  const [unsent, setUnsent] = useState<{ photo: Blob; key: string } | null>(null);
  const [preview, setPreview] = useState("");
  const [result, setResult] = useState<ActionResult | null>(null);
  const [trouble, setTrouble] = useState<Key | null>(null);
  const say = useRef(onTell);
  say.current = onTell;
  useEffect(() => { say.current(user ? [deed.name] : ["sign"]); }, []); // eslint-disable-line react-hooks/exhaustive-deps -- once, when the page opens
  useEffect(() => () => URL.revokeObjectURL(preview), [preview]);

  const join = async (sign: Sign) => {
    setJoining(sign);
    setTrouble(null);
    try { onUser(await joinWith(sign, hi)); say.current(["signed", deed.name]); } catch { setTrouble("failed"); say.current(["noair"]); }
    setJoining(null);
  };

  const send = async (photo: Blob, key: string = crypto.randomUUID()) => {
    setTrouble(null);
    setUnsent({ photo, key });
    setPreview(URL.createObjectURL(photo));
    say.current(["sending"]);
    try {
      const answer = await sendPhoto({ type: deed.type, kind: deed.kind, photo, key, before }, setStep);
      count("photo_sent", { type: deed.name, status: answer.status, view: "easy" });
      setResult(answer);
      setUnsent(null);
      say.current([answerOf(answer).key]);
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) { onUser(null); say.current(["sign"]); } // signed out meanwhile: choose a sign, then the photo is still here
      const why: Key = /denied|permission/i.test((e as Error).message) ? "allow" : "failed";
      setTrouble(why);
      if (!(e instanceof ApiError && e.status === 401)) say.current([why]);
    } finally { setStep(null); }
  };

  const taken = (photo: Blob) => {
    setCamera(false);
    if (deed.type === "cleanup" && !before) { setBefore(photo); say.current(["cleaned"]); } else void send(photo);
  };
  const open = async () => {
    if (!native) { setCamera(true); return; }
    try { taken(await nativePhoto()); } catch { /* the person closed the camera */ }
  };

  if (!user) return (
    <div className="tiles signs">
      {SIGNS.map((s) => <button key={s} className={`tile t-${s}`} disabled={!!joining} data-on={joining === s || undefined} onClick={() => void join(s)}><Picture name={s} /><span>{NAMES[s][i]}</span></button>)}
    </div>
  );

  if (result) {
    const a = answerOf(result);
    return (
      <div className={`answer ${a.ok ? "ok" : "no"}`}>
        {result.status === "approved" && <div className="leaves" aria-hidden="true">{Array.from({ length: 14 }, (_, k) => <i key={k} style={{ left: `${(k * 37) % 100}%`, animationDelay: `${(k % 7) * 0.18}s` }} />)}</div>}
        <div className="medal"><Picture name={a.picture} /></div>
        {preview && <img src={preview} alt="" />}
        {result.points > 0 && <b className="points">+{result.points}</b>}
        {a.ok ? <button className="tile t-ours wide" onClick={onDone} aria-label={NAMES.ours[i]}><Picture name="ours" /></button>
          : a.key !== "far" && <button className="shutter" onClick={() => { setResult(null); void open(); }} aria-label={hi ? "फिर से फ़ोटो लें" : "Take it again"}><CameraIcon /></button>}
      </div>
    );
  }

  return (
    <div className="take">
      <div className={`tile show t-${deed.name}`}><Picture name={deed.name} />{before && <i className="tick"><Picture name="yes" /></i>}</div>
      {step ? (
        <div className="going" role="progressbar" aria-label={hi ? "भेजा जा रहा है" : "Sending"}>
          {preview && <img src={preview} alt="" />}
          <ol>{(["locate", "upload", "verify"] as Step[]).map((s, k, all) => <li key={s} className={k <= all.indexOf(step) ? "on" : ""}><Picture name={(["far", "report", "eyes"] as const)[k]} /></li>)}</ol>
        </div>
      ) : unsent ? (
        <div className="going">
          {preview && <img src={preview} alt="" />}
          <button className="shutter" onClick={() => void send(unsent.photo, unsent.key)} aria-label={hi ? "यही फ़ोटो फिर भेजें" : "Send the same photo again"}><Picture name="retake" /></button>
        </div>
      ) : (
        <button className="shutter" onClick={() => void open()} aria-label={hi ? "फ़ोटो लें" : "Take the photo"}><CameraIcon /></button>
      )}
      {trouble && <p className="small" role="alert">{trouble === "allow" ? (hi ? "जगह देखने की इजाज़त दें, फिर भेजें।" : "Allow your location, then send again.") : hi ? "नहीं जा पाई। फिर भेजें।" : "It did not go. Send it again."}</p>}
      {camera && <WebCamera pictures hi={hi} onCapture={taken} onCancel={() => setCamera(false)} />}
    </div>
  );
}
