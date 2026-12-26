// Help: what to do for breathing trouble, smoke or a fire, and one tap to call. It needs no data, so it also opens offline.
import Tabs from "../components/Tabs";
import { useState } from "react";
import { Link } from "react-router-dom";
import type { Lang } from "../api";
import { useToast } from "../components/Toast";
import { PhoneIcon } from "../icons";
import { whereAmI } from "../near";

const CALLS: { number: string; name: [string, string]; main?: boolean }[] = [
  { number: "112", name: ["Any emergency", "कोई भी आपात स्थिति"], main: true },
  { number: "108", name: ["Ambulance", "एम्बुलेंस"] }, { number: "101", name: ["Fire", "आग"] },
];
type Kind = "breath" | "smoke" | "fire";
// Asthma steps: NHS, "How to treat an asthma attack" (nhs.uk/conditions/asthma), read on 26 December 2026.
const STEPS: Record<Kind, { name: [string, string]; now: [string, string]; steps: [string, string][] }> = {
  breath: { name: ["Trouble breathing", "साँस में तकलीफ़"],
    now: ["Call 112 now if they can't speak a full sentence, their lips look blue or grey, they are drowsy, they are getting worse, the inhaler isn't helping, or there is no inhaler.",
      "अगर पूरा वाक्य नहीं बोल पा रहे, होंठ नीले या भूरे हैं, नींद जैसी आ रही है, हालत बिगड़ रही है, इनहेलर काम नहीं कर रहा या है ही नहीं, तो अभी 112 पर फ़ोन करें।"],
    steps: [["Sit up straight. Try to stay calm.", "सीधे बैठें। शांत रहने की कोशिश करें।"],
      ["Blue reliever inhaler: 1 puff every 30 to 60 seconds until you feel better, up to 10 puffs. Shake it between puffs, and use a spacer if you have one.", "नीला रिलीवर इनहेलर: आराम होने तक हर 30 से 60 सेकंड में 1 पफ़, ज़्यादा से ज़्यादा 10। हर बार हिलाएँ, स्पेसर हो तो लगाएँ।"],
      ["AIR or MART inhaler: 1 puff every 1 to 3 minutes, up to 6 puffs.", "AIR या MART इनहेलर: हर 1 से 3 मिनट में 1 पफ़, ज़्यादा से ज़्यादा 6।"],
      ["If your doctor gave you a plan with other numbers, follow that plan.", "डॉक्टर ने अलग मात्रा बताई है तो वही मानें।"]] },
  smoke: { name: ["Smoke around me", "आसपास धुआँ"],
    now: ["If the smoke is thick or someone feels faint, move them away from it and call 112.", "धुआँ घना हो या किसी को चक्कर आए तो उन्हें दूर ले जाएँ और 112 पर फ़ोन करें।"],
    steps: [["Move away from the smoke, or go indoors and close the windows and doors.", "धुएँ से दूर जाएँ, या अंदर जाकर खिड़की-दरवाज़े बंद करें।"],
      ["If you have to stay near it, wear an N95 that fits. A cloth or surgical mask does little against smoke.", "पास रहना पड़े तो ठीक से लगा N95 पहनें। कपड़े या सर्जिकल मास्क से धुआँ कम ही रुकता है।"],
      ["Don't try to put out burning waste yourself. Plastic smoke is harmful.", "जलता कचरा खुद बुझाने की कोशिश न करें। प्लास्टिक का धुआँ नुकसान करता है।"],
      ["When you are safe, report it with one photo.", "सुरक्षित होने पर एक फ़ोटो से रिपोर्ट करें।"]] },
  fire: { name: ["The fire is spreading", "आग फैल रही है"],
    now: ["Get out first. Then call 101 for the fire service, or 112.", "पहले बाहर निकलें। फिर 101 (दमकल) या 112 पर फ़ोन करें।"],
    steps: [["Warn people nearby. Leave your things.", "आसपास के लोगों को बताएँ। सामान छोड़ दें।"], ["Use the stairs, not the lift.", "सीढ़ी से जाएँ, लिफ़्ट से नहीं।"],
      ["In smoke, stay low. The air is clearer near the floor.", "धुएँ में झुककर चलें। नीचे हवा साफ़ होती है।"], ["Tell the fire service the building and the nearest gate.", "दमकल को इमारत और सबसे पास का गेट बताएँ।"]] },
};

export default function Help({ lang }: { lang: Lang }) {
  const hi = lang === "hi", i = hi ? 1 : 0;
  const toast = useToast();
  const [kind, setKind] = useState<Kind>("breath");
  const [finding, setFinding] = useState(false);

  /** Send a map link of where the phone is, through whatever app the person picks. */
  const sendPlace = async () => {
    setFinding(true);
    try {
      const { lat, lon } = await whereAmI();
      const text = `${hi ? "मुझे मदद चाहिए। मैं यहाँ हूँ:" : "I need help. I am here:"} https://maps.google.com/?q=${lat.toFixed(6)},${lon.toFixed(6)}`;
      if (navigator.share) await navigator.share({ text }).catch(() => undefined);
      else window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noreferrer");
    } catch { toast(hi ? "कृपया स्थान की अनुमति दें।" : "Please allow location access, then try again.", "bad"); }
    setFinding(false);
  };

  const now = STEPS[kind];
  return (
    <div className="page help">
      <h1>{hi ? "अभी मदद चाहिए?" : "Need help now?"}</h1>
      <div className="calls">
        {CALLS.map((c) => <a key={c.number} href={`tel:${c.number}`} className={c.main ? "main" : undefined}><PhoneIcon /><b>{c.number}</b><span>{c.name[i]}</span></a>)}
      </div>
      <div className="row">
        <button className="btn" disabled={finding} onClick={() => void sendPlace()}>{finding ? (hi ? "जगह देखी जा रही है…" : "Finding you…") : hi ? "किसी को मेरी जगह भेजें" : "Send someone my location"}</button>
        <Link className="plain" to="/near?what=hospital">{hi ? "पास के अस्पताल" : "Hospitals near me"}</Link>
        <Link className="plain" to="/near?what=chemist">{hi ? "पास की दवा दुकान" : "Chemists near me"}</Link>
      </div>
      <Tabs label={hi ? "क्या हो रहा है" : "What is happening"}>
        {(Object.keys(STEPS) as Kind[]).map((k) => <button key={k} aria-pressed={k === kind} onClick={() => setKind(k)}>{STEPS[k].name[i]}</button>)}
      </Tabs>
      <p className="urgentnote">{now.now[i]}</p>
      <ol className="todo">{now.steps.map((s) => <li key={s[0]}>{s[i]}</li>)}</ol>
      {kind === "smoke" && <Link className="btn" to="/act">{hi ? "रिपोर्ट करें" : "Report it"}</Link>}
      <p className="note end">{hi ? "यह सामान्य प्राथमिक जानकारी है, डॉक्टर की सलाह की जगह नहीं। दमे के चरण: NHS (ब्रिटेन)। यह पेज बिना इंटरनेट भी खुलता है, अगर आप साइट पहले खोल चुके हैं।"
        : "General first steps, not a replacement for a doctor. The asthma steps are from the NHS in the UK. This page also opens without internet once you have visited the site."} <a href="https://www.nhs.uk/conditions/asthma/" target="_blank" rel="noreferrer">nhs.uk</a></p>
    </div>
  );
}
