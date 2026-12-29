// Act: pick an action, take a LIVE camera photo (never the gallery) + GPS, submit, show the result.
// App: native camera (Capacitor). Website: live browser camera preview (getUserMedia), no file picker.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { Camera, CameraResultType, CameraSource } from "@capacitor/camera";
import { Geolocation } from "@capacitor/geolocation";
import { api, ApiError, uploadUrl, type ActionResult, type ActionType, type Hotspot, type Lang, type ReportKind, type User } from "../api";
import { clearDraft, loadDraft, saveDraft } from "../draft";
import { count } from "../track";
import { useToast } from "../components/Toast";
import AccountForm from "../components/AccountForm";
import MyActions from "../components/MyActions";
import { placeName } from "../components/ReportSteps";
import { CameraIcon, CheckIcon } from "../icons";
import { useMarks } from "../marks";
import { distance, metres, whereAmI } from "../near";
import Sky from "../components/Sky";

type Stage = "before" | "after";
type Step = "locate" | "upload" | "verify";
const STEPS: { key: Step; en: string; hi: string }[] = [
  { key: "locate", en: "Finding where you are", hi: "आपकी जगह देखी जा रही है" },
  { key: "upload", en: "Sending the photo", hi: "फ़ोटो भेजी जा रही है" },
  { key: "verify", en: "Checking the photo", hi: "फ़ोटो जाँची जा रही है" },
];
const DONE: Record<Step, number> = { locate: 25, upload: 60, verify: 90 }; // how full the bar is at each step
// What every photo has to pass before it counts.
const CHECKS: [[string, string], [string, string]][] = [
  [["Taken just now", "अभी ली गई"], ["The photo time matches our clock", "फ़ोटो का समय हमारी घड़ी से मिलता है"]],
  [["On or near campus", "कैंपस पर या पास"], ["Your phone was at the spot", "आपका फ़ोन उसी जगह था"]],
  [["Not used before", "पहले इस्तेमाल नहीं हुई"], ["No earlier photo looks the same", "कोई पुरानी फ़ोटो ऐसी नहीं है"]],
  [["Shows what you say", "वही दिखाती है"], ["The photo model agrees, or a person decides", "फ़ोटो मॉडल सहमत है, या कोई व्यक्ति तय करता है"]],
];

/** The three things that happen after the shutter, ticked as they finish. */
function Progress({ step, hi }: { step: Step; hi: boolean }) {
  const at = STEPS.findIndex((s) => s.key === step);
  return (
    <ol className="steps" aria-live="polite">
      {STEPS.map((s, i) => <li key={s.key} className={i < at ? "y" : i === at ? "now" : ""}><strong>{hi ? s.hi : s.en}</strong></li>)}
    </ol>
  );
}

type Choice = { type: ActionType; kind?: ReportKind; en: string; hi: string; how: [string, string] };
const ACTIONS: Choice[] = [
  { type: "dumping_report", kind: "smoke", en: "Report burning or smoke", hi: "जलता कचरा या धुआँ बताएँ", how: ["One photo from a safe distance.", "सुरक्षित दूरी से एक फ़ोटो।"] },
  { type: "dumping_report", kind: "water", en: "Report bad water", hi: "गंदा पानी बताएँ", how: ["One photo of the tap water, the leak or the sewage.", "नल के पानी, टूटी पाइप या सीवर की एक फ़ोटो।"] },
  { type: "dumping_report", kind: "drain", en: "Report a blocked drain", hi: "बंद नाली या जमा पानी बताएँ", how: ["One photo of the drain or the standing water.", "नाली या जमा पानी की एक फ़ोटो।"] },
  { type: "dumping_report", kind: "tree", en: "Report tree cutting", hi: "पेड़ कटने की सूचना दें", how: ["One photo of the tree or the stump, from a safe distance.", "पेड़ या ठूँठ की एक फ़ोटो, सुरक्षित दूरी से।"] },
  { type: "dumping_report", kind: "waste", en: "Report dumped waste", hi: "फेंका हुआ कचरा बताएँ", how: ["One photo of the waste.", "कचरे की एक फ़ोटो।"] },
  { type: "cleanup", en: "I cleaned a spot", hi: "मैंने जगह साफ़ की", how: ["A photo before and a photo after.", "पहले और बाद की फ़ोटो।"] },
  { type: "segregated_bin", en: "I sorted my waste", hi: "मैंने कचरा अलग किया", how: ["One photo of the sorted waste.", "अलग किए कचरे की एक फ़ोटो।"] },
  { type: "sapling", en: "I planted a sapling", hi: "मैंने पौधा लगाया", how: ["One photo of the plant.", "पौधे की एक फ़ोटो।"] },
];

/** Name of a choice in the draft kept on this device. Waste keeps the name it had when it was the only report. */
const keyOf = (a: Choice): string => (a.kind && a.kind !== "waste" ? a.kind : a.type);

// Points when approved (SPEC §8; backend scoring.py is the source of truth).
const POINTS: Record<ActionType, number> = { sapling: 4, segregated_bin: 2, cleanup: 5, dumping_report: 2 };
const native = Capacitor.isNativePlatform();

/** App only: open the native camera (camera only, no gallery) and return the photo as a Blob. */
async function nativePhoto(): Promise<Blob> {
  const photo = await Camera.getPhoto({ source: CameraSource.Camera, resultType: CameraResultType.Uri, quality: 80 });
  return (await fetch(photo.webPath!)).blob();
}

/** Website only: live camera preview with a capture button (no file or gallery picker). */
function WebCamera({ hi, onCapture, onCancel }: { hi: boolean; onCapture: (b: Blob) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let stream: MediaStream | undefined;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(hi ? "कैमरा केवल सुरक्षित (https) पेज पर चलता है।" : "The camera only works on a secure (https) page, e.g. biomantra.vercel.app.");
      return;
    }
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then((s) => {
        stream = s;
        if (video.current) { video.current.srcObject = s; video.current.play().catch(() => undefined); }
      })
      .catch(() => setError(hi ? "कैमरा की अनुमति दें और फिर से कोशिश करें।" : "Please allow camera access in your browser and try again."));
    return () => stream?.getTracks().forEach((track) => track.stop());
  }, [hi]);

  /** Grab the current video frame as a JPEG. */
  const capture = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth;
    canvas.height = v.videoHeight;
    canvas.getContext("2d")!.drawImage(v, 0, 0);
    canvas.toBlob((b) => b && onCapture(b), "image/jpeg", 0.88);
  };

  // Rendered on <body>: a parent with backdrop-filter would otherwise trap this full-screen layer.
  return createPortal(
    <div className="camera">
      {error ? <p className="problem" role="alert">{error}</p> : <video ref={video} playsInline muted />}
      <div className="row">
        <button className="btn quiet" onClick={onCancel}>{hi ? "रद्द करें" : "Cancel"}</button>
        {!error && <button className="btn" onClick={capture}><CameraIcon /> {hi ? "फ़ोटो लें" : "Take photo"}</button>}
      </div>
    </div>,
    document.body,
  );
}

const NEAR_M = 80; // a report this close is probably the same problem

/** Before a new report: is this problem already reported? One tap adds to that report instead of making a second one. */
function AlreadyReported({ lang, kind }: { lang: Lang; kind: ReportKind }) {
  const hi = lang === "hi";
  const [near, setNear] = useState<{ spot: Hotspot; far: number }[]>([]);
  const { mine, toggle, fresh } = useMarks();
  useEffect(() => {
    let live = true;
    Promise.all([whereAmI(), api.hotspots()]).then(([me, all]) => live && setNear(all.filter((s) => s.open && (s.kind ?? "waste") === kind)
      .map((spot) => ({ spot, far: metres(me, spot) })).filter((n) => n.far <= NEAR_M).sort((a, b) => a.far - b.far).slice(0, 3))).catch(() => undefined);
    return () => { live = false; };
  }, [kind]);
  if (!near.length) return null;
  return (
    <section className="near" aria-live="polite">
      <h2>{hi ? "क्या यह इनमें से एक है?" : "Is it one of these?"}</h2>
      <ul className="sent">
        {near.map(({ spot: old, far }) => {
          const spot = fresh(old), sent = mine.sent.includes(spot.id), seen = mine.marks[spot.id]?.includes("seen");
          return (
            <li key={spot.id}>
              {spot.photo_url && <img src={uploadUrl(spot.photo_url, true)} alt="" width={96} height={96} />}
              <div><h3>{placeName(spot, lang)}</h3><p className="note">{hi ? `${distance(far, true)} दूर` : `${distance(far)} from you`}</p>
                <div className="row tight">
                  {sent ? <span>{hi ? "यह आपने ही भेजी थी" : "You already sent this one"}</span>
                    : <button className="toggle" aria-pressed={!!seen} onClick={() => void toggle(spot, "seen")}>{hi ? "हाँ, मुझे भी दिखा" : "Yes, I see it too"}</button>}
                  <Link className="plain" to={`/reports?id=${spot.id}`}>{hi ? "देखें" : "Open"}</Link>
                </div></div>
            </li>
          );
        })}
      </ul>
      <p>{hi ? "नहीं? तो नीचे से नई फ़ोटो भेजें।" : "If it's something else, send a new photo below."}</p>
    </section>
  );
}

const STATUS: Record<ActionResult["status"], [string, string]> = {
  approved: ["Counted", "मंज़ूर"], needs_review: ["A person will check it", "कोई व्यक्ति जाँचेगा"], rejected: ["Not counted", "मंज़ूर नहीं"],
};

export default function Act({ lang, user, onUser }: { lang: Lang; user: User | null; onUser: (u: User) => void }) {
  const [params, setParams] = useSearchParams();
  const reportId = Number(params.get("report")) || null; // set when someone sends the proof for a known report
  const [spot, setSpot] = useState<Hotspot | null>(null);
  const [place, setPlace] = useState(params.get("say") ?? ""); // words from the box on the first page
  const [pick, setPick] = useState<Choice | null>(() => ACTIONS.find((a) => (params.get("do") ? a.type === params.get("do") : reportId ? a.type === "cleanup" : a.kind === (params.get("kind") ?? (params.get("say") ? "waste" : "none")))) ?? null);
  const type = pick?.type ?? null, kind = pick?.kind ?? null;
  const [before, setBefore] = useState<Blob | null>(null);
  const [camera, setCamera] = useState<Stage | null>(null);
  const [busy, setBusy] = useState<Step | "">("");
  const [error, setError] = useState("");
  const [unsent, setUnsent] = useState<{ photo: Blob; key: string } | null>(null); // a photo that did not go through
  const [result, setResult] = useState<ActionResult | null>(null);
  const toast = useToast();
  const [preview, setPreview] = useState("");
  const hi = lang === "hi";

  useEffect(() => {
    if (!reportId) return;
    api.hotspots().then((all) => {
      const found = all.find((h) => h.id === reportId && h.open);
      if (found) setSpot(found);
      else { setParams({}, { replace: true }); setPick(null); setError(hi ? "यह रिपोर्ट पहले ही बंद हो चुकी है।" : "That report is already closed."); }
    }).catch((e: Error) => setError(e.message));
  }, [reportId]); // eslint-disable-line react-hooks/exhaustive-deps

  // An unfinished report comes back when the page is opened again.
  const [restored, setRestored] = useState(!!type);
  useEffect(() => {
    if (restored) return;
    let live = true;
    void loadDraft().then((d) => {
      if (!live) return;
      setRestored(true);
      const known = ACTIONS.find((a) => keyOf(a) === d?.type);
      if (!d || !known) return;
      setPick(known); setPlace(d.place); setBefore(d.before);
      toast(hi ? "आपकी अधूरी रिपोर्ट वापस आ गई" : "Your unfinished report is back", "info", { label: hi ? "हटाएँ" : "Clear", run: reset });
    });
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!restored || reportId || !pick || result || (!place && !before)) return;
    const id = setTimeout(() => void saveDraft({ type: keyOf(pick), place, before }), 400);
    return () => clearTimeout(id);
  }, [restored, reportId, pick, place, before, result]);

  const reset = () => { void clearDraft(); setUnsent(null); setParams({}, { replace: true }); setSpot(null); setPlace(""); setPick(null); setBefore(null); setCamera(null); setResult(null); setError(""); setPreview(""); };

  /** Read GPS, then POST the photo (and the before photo for a cleanup) to /actions. */
  const submit = async (photo: Blob, key: string = crypto.randomUUID()) => {
    if (!type) return;
    setError("");
    setUnsent(null);
    setPreview(URL.createObjectURL(photo));
    try {
      setBusy("locate");
      const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 20000 });
      const form = new FormData();
      form.append("action_type", type);
      form.append("lat", String(pos.coords.latitude));
      form.append("lon", String(pos.coords.longitude));
      form.append("client_time", new Date().toISOString());
      form.append("send_key", key); // the same photo sent again counts once
      form.append("photo", photo, "photo.jpg");
      if (type === "cleanup" && before) form.append("before_photo", before, "before.jpg");
      if (type === "cleanup" && spot) form.append("report_id", String(spot.id));
      if (kind) form.append("report_kind", kind);
      if (type === "dumping_report" && place.trim()) form.append("place", place.trim());
      setBusy("upload");
      const verifying = setTimeout(() => setBusy("verify"), 900); // upload of a ~1 MB photo, then the server checks
      const answer = await api.submitAction(form).finally(() => clearTimeout(verifying));
      setResult(answer);
      void clearDraft();
      count("photo_sent", { type: keyOf(pick!), status: answer.status });
      window.scrollTo(0, 0);
    } catch (e) {
      const msg = (e as Error).message || "";
      if (!(e instanceof ApiError) || e.status === 429 || e.status >= 500) setUnsent({ photo, key }); // nothing wrong with the photo itself
      setError(/denied|permission/i.test(msg)
        ? (hi ? "कृपया स्थान की अनुमति दें और फिर से कोशिश करें।" : "Please allow location access, then try again.")
        : msg);
    } finally {
      setBusy("");
    }
  };

  /** Handle a captured photo for the given stage. */
  const handlePhoto = (stage: Stage, photo: Blob) => {
    setCamera(null);
    if (stage === "before") setBefore(photo);
    else void submit(photo);
  };

  /** Open the camera for a stage: native camera in the app, live preview on the website. */
  const open = async (stage: Stage) => {
    setError("");
    if (!native) { setCamera(stage); return; }
    try { handlePhoto(stage, await nativePhoto()); } catch (e) { setError((e as Error).message); }
  };

  if (result) {
    return (
      <>
      <Sky title={STATUS[result.status][hi ? 1 : 0]}>
          {result.points > 0 && <p className="lead">{hi ? `${result.points} अंक जुड़े।` : `${result.points} points added.`}</p>}
      </Sky>
      <div className="page two">
        <div>
          <ul className="lines">{result.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
          {kind === "water" && <p className="urgentnote">{hi ? "ठीक होने तक यह पानी बिना उबाले न पिएँ।" : "Until it is fixed, don't drink this water without boiling it."} <Link to="/help?what=water">{hi ? "क्या करें" : "What to do"}</Link></p>}
          {kind === "smoke" && <p className="urgentnote">{hi ? "धुएँ से दूर रहें।" : "Stay away from the smoke."} <Link to="/help?what=smoke">{hi ? "क्या करें" : "What to do"}</Link></p>}
          <div className="row">
            <button className="btn" onClick={reset}>{hi ? "एक और भेजें" : "Send another"}</button>
            <Link className="plain" to="/reports">{hi ? "सभी रिपोर्टें" : "See all reports"}</Link>
          </div>
        </div>
        {preview && <img className="photo" src={preview} alt={hi ? "आपकी फ़ोटो" : "Your photo"} />}
      </div>
      </>
    );
  }

  const fixed = spot && (spot.kind ?? "waste") !== "waste"; // anything but waste is "solved", not "clean"
  const nextStage: Stage = type === "cleanup" && !before && !spot ? "before" : "after";
  return (
    <>
      <Sky title={spot ? (fixed ? (hi ? "ठीक होने का सबूत" : "Proof that it is solved") : hi ? "सफ़ाई का सबूत" : "Proof that it is clean") : (hi ? "आप क्या बताना चाहते हैं?" : "What would you like to send?")}>
          <p>{spot ? (hi ? `${placeName(spot, lang)}: उसी जगह खड़े होकर एक फ़ोटो लें।` : `${placeName(spot, lang)}: stand at the same spot and take one photo.`)
            : user ? (hi ? `अंक ${user.name} के नाम जुड़ेंगे।` : `Points go to ${user.name}, ${user.institution}.`)
              : (hi ? "एक चुनें, एक फ़ोटो लें। कोई ईमेल नहीं चाहिए।" : "Choose one, take one photo. No email needed.")}</p>
      </Sky>
      <div className="page two">
        <div>
          {!spot && !reportId && <ul className="rows picks" role="radiogroup" aria-label={hi ? "प्रकार" : "Type"}>
            {ACTIONS.map((a) => (
              <li key={keyOf(a)} role="none">
                <button role="radio" aria-checked={pick === a} disabled={!!busy}
                  onClick={() => { setPick(a); setBefore(null); setCamera(null); setError(""); setUnsent(null); }}>
                  <strong>{hi ? a.hi : a.en}</strong><span>{POINTS[a.type]} {hi ? "अंक" : "points"}</span>
                  <small>{a.how[hi ? 1 : 0]}</small>
                </button>
              </li>
            ))}
          </ul>}
          {kind && !busy && <AlreadyReported lang={lang} kind={kind} />}
          {type === "dumping_report" && !busy && (
            <label>{hi ? "यह कहाँ है? (ज़रूरी नहीं)" : "Where is it? (optional)"}
              <input value={place} maxLength={60} onChange={(e) => setPlace(e.target.value)} placeholder={hi ? "जैसे कैंटीन के पीछे" : "For example, behind the canteen"} />
            </label>
          )}
          {kind === "water" && !busy && <p className="note">{hi ? "बदबू, रंग या स्वाद अलग हो तो पानी न पिएँ। " : "If it smells, looks or tastes wrong, don't drink it. "}<Link to="/help?what=water">{hi ? "पानी सुरक्षित कैसे करें" : "How to make water safe"}</Link></p>}
          {kind === "smoke" && !busy && <p className="note">{hi ? "आग फैल रही हो तो पहले " : "If the fire is spreading, first call "}<a href="tel:101">101</a>{hi ? " पर फ़ोन करें।" : "."}</p>}
          {kind === "drain" && !busy && <p className="note">{hi ? "जमा पानी में न उतरें। उसमें खुला गड्ढा या बिजली का तार हो सकता है। " : "Don't step into the water. It can hide an open drain or a live wire. "}<Link to="/help?what=flood">{hi ? "क्या करें" : "What to do"}</Link></p>}
          {kind === "tree" && !busy && <p className="note">{hi ? "पेड़ काटने वालों से बहस न करें। कई शहरों में पेड़ काटने की अनुमति लगती है, जाँच दफ़्तर करेगा।" : "Don't argue with the people cutting. Many cities require permission to cut a tree, and the office can check it."}</p>}
          {type && camera && <WebCamera hi={hi} onCapture={(b) => handlePhoto(camera, b)} onCancel={() => setCamera(null)} />}
          {before && !busy && <p className="good">{hi ? "पहले की फ़ोटो ली गई। अब सफ़ाई के बाद की लें।" : "The first photo is saved. Now take one after cleaning."}</p>}
          {!busy && type && !user && <div className="joinbox"><AccountForm lang={lang} title={hi ? "किसके नाम से भेजें?" : "Who is sending it?"} onDone={onUser} /></div>}
          {!busy && (user || !type) && (
            <button className={unsent ? "btn wide quiet" : "btn wide"} disabled={!type || (!!reportId && !spot)} onClick={() => open(nextStage)}><CameraIcon />
              {!type ? (hi ? "ऊपर से एक चुनें" : "Choose one above")
                : type !== "cleanup" || spot ? (hi ? "फ़ोटो लें और भेजें" : "Take the photo and send")
                  : nextStage === "before" ? (hi ? "पहले की फ़ोटो लें" : "Take the photo before cleaning")
                    : (hi ? "बाद की फ़ोटो लें और भेजें" : "Take the photo after and send")}
            </button>
          )}
          {busy && <div className="btn wide loadbar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={DONE[busy]} aria-label={hi ? "भेजा जा रहा है" : "Sending"} style={{ ["--done-at" as string]: DONE[busy] / 100 }}><i /><span>{STEPS.find((s) => s.key === busy)?.[hi ? "hi" : "en"]}</span></div>}
          {busy && <Progress step={busy} hi={hi} />}
          {error && <p className="bad" role="alert">{error}</p>}
          {unsent && !busy && <div className="row"><button className="btn" onClick={() => void submit(unsent.photo, unsent.key)}>{hi ? "यही फ़ोटो फिर भेजें" : "Send the same photo again"}</button></div>}
        </div>
        <aside>
          {spot?.photo_url && !busy && <figure className="before"><img className="photo" src={uploadUrl(spot.photo_url)} alt={hi ? "रिपोर्ट की फ़ोटो" : "Photo sent with the report"} /><figcaption>{hi ? "रिपोर्ट के समय" : "When it was reported"}</figcaption></figure>}
          {busy && preview ? <img className="photo" src={preview} alt={hi ? "आपकी फ़ोटो" : "Your photo"} /> : (
            <>
              <h2>{hi ? "हर फ़ोटो की जाँच" : "How each photo is checked"}</h2>
              <ul className="checks">{CHECKS.map(([name, how]) => <li key={name[0]}><CheckIcon /><span><b>{name[hi ? 1 : 0]}</b><br />{how[hi ? 1 : 0]}</span></li>)}</ul>
              <p className="note">{hi ? "केवल लाइव कैमरा चलता है, गैलरी नहीं।" : "Only the live camera works here, not your gallery."}</p>
            </>
          )}
        </aside>
      </div>
      {user && <MyActions lang={lang} />}
    </>
  );
}
