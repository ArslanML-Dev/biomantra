// Help: what to do for breathing trouble, heat stroke, storms, floods, unsafe water, smoke or a fire, and one tap to call. It needs no data, so it also opens offline.
import Tabs from "../components/Tabs";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { Lang } from "../api";
import { useToast } from "../components/Toast";
import { PhoneIcon } from "../icons";
import { whereAmI } from "../near";
import { STEPS, type HelpKind as Kind } from "../firstaid";
import Sky from "../components/Sky";

const CALLS: { number: string; name: [string, string]; main?: boolean }[] = [
  { number: "112", name: ["Any emergency", "कोई भी आपात स्थिति"], main: true },
  { number: "108", name: ["Ambulance", "एम्बुलेंस"] }, { number: "101", name: ["Fire", "आग"] },
];
export default function Help({ lang }: { lang: Lang }) {
  const hi = lang === "hi", i = hi ? 1 : 0;
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const asked = params.get("what") ?? "", kind: Kind = asked in STEPS ? asked as Kind : "breath";
  const setKind = (k: Kind) => setParams({ what: k }, { replace: true, preventScrollReset: true });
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
    <>
      <Sky title={hi ? "अभी मदद चाहिए?" : "Need help now?"} />
    <div className="page help">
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
      {(kind === "smoke" || kind === "water") && <Link className="btn" to={`/act?kind=${kind}`}>{hi ? "रिपोर्ट करें" : "Report it"}</Link>}
      <p className="note end">{hi ? "यह सामान्य प्राथमिक जानकारी है, डॉक्टर की सलाह की जगह नहीं। दमे के चरण: NHS (ब्रिटेन)। लू: भारत का स्वास्थ्य सेवा महानिदेशालय। बिजली: NDMA। बाढ़: भारत का राष्ट्रीय रोग नियंत्रण केंद्र। पानी: CDC (अमेरिका)। यह पेज बिना इंटरनेट भी खुलता है, अगर आप साइट पहले खोल चुके हैं।"
        : "General first steps, not a replacement for a doctor. The asthma steps follow the NHS in the UK, the heat steps India's Directorate General of Health Services, the lightning steps India's National Disaster Management Authority, the flood steps India's National Centre for Disease Control, and the water steps the CDC in the US. This page also opens without internet once you have visited the site."} <a href="https://www.nhs.uk/conditions/asthma/" target="_blank" rel="noreferrer">nhs.uk</a>, <a href="https://static.pib.gov.in/WriteReadData/specificdocs/documents/2026/may/doc2026518872201.pdf" target="_blank" rel="noreferrer">pib.gov.in</a>, <a href="https://www.freepressjournal.in/india/how-to-save-yourself-from-lightning-ndma-releases-dos-and-donts-with-life-saving-first-aid-instructions-check-here" target="_blank" rel="noreferrer">{hi ? "NDMA की सलाह" : "NDMA advice"}</a>, <a href="https://ncdc.mohfw.gov.in/wp-content/uploads/2024/07/1_NPCCHH_Public-Health-Advisory_Floods_090822.pdf" target="_blank" rel="noreferrer">ncdc.mohfw.gov.in</a>, <a href="https://www.cdc.gov/water-emergency/about/index.html" target="_blank" rel="noreferrer">cdc.gov</a></p>
    </div>
    </>
  );
}
