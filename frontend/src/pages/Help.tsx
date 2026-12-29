// Help: what to do for breathing trouble, heat stroke, storms, floods, unsafe water, smoke or a fire, and one tap to call. It needs no data, so it also opens offline.
import Tabs from "../components/Tabs";
import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import type { Lang } from "../api";
import { useToast } from "../components/Toast";
import { PhoneIcon } from "../icons";
import { whereAmI } from "../near";
import Sky from "../components/Sky";

const CALLS: { number: string; name: [string, string]; main?: boolean }[] = [
  { number: "112", name: ["Any emergency", "कोई भी आपात स्थिति"], main: true },
  { number: "108", name: ["Ambulance", "एम्बुलेंस"] }, { number: "101", name: ["Fire", "आग"] },
];
type Kind = "breath" | "heat" | "storm" | "flood" | "water" | "smoke" | "fire";
// Asthma steps: NHS, "How to treat an asthma attack" (nhs.uk/conditions/asthma), read on 26 December 2026.
const STEPS: Record<Kind, { name: [string, string]; now: [string, string]; steps: [string, string][] }> = {
  breath: { name: ["Trouble breathing", "साँस में तकलीफ़"],
    now: ["Call 112 now if they can't speak a full sentence, their lips look blue or grey, they are drowsy, they are getting worse, the inhaler isn't helping, or there is no inhaler.",
      "अगर पूरा वाक्य नहीं बोल पा रहे, होंठ नीले या भूरे हैं, नींद जैसी आ रही है, हालत बिगड़ रही है, इनहेलर काम नहीं कर रहा या है ही नहीं, तो अभी 112 पर फ़ोन करें।"],
    steps: [["Sit up straight. Try to stay calm.", "सीधे बैठें। शांत रहने की कोशिश करें।"],
      ["Blue reliever inhaler: 1 puff every 30 to 60 seconds until you feel better, up to 10 puffs. Shake it between puffs, and use a spacer if you have one.", "नीला रिलीवर इनहेलर: आराम होने तक हर 30 से 60 सेकंड में 1 पफ़, ज़्यादा से ज़्यादा 10। हर बार हिलाएँ, स्पेसर हो तो लगाएँ।"],
      ["AIR or MART inhaler: 1 puff every 1 to 3 minutes, up to 6 puffs.", "AIR या MART इनहेलर: हर 1 से 3 मिनट में 1 पफ़, ज़्यादा से ज़्यादा 6।"],
      ["If your doctor gave you a plan with other numbers, follow that plan.", "डॉक्टर ने अलग मात्रा बताई है तो वही मानें।"]] },
  // Heat: Directorate General of Health Services advisory, 18 May 2026. Water: CDC, "How to Make Water Safe in an Emergency". Both read on 26 December 2026.
  heat: { name: ["Heat stroke", "लू लगना"],
    now: ["Call 108 or 112 now if someone who is very hot is confused, has fainted or has stopped sweating.",
      "अगर किसी का शरीर बहुत गर्म है और वह उलझन में है, बेहोश है या पसीना आना बंद हो गया है, तो अभी 108 या 112 पर फ़ोन करें।"],
    steps: [["Move them to a cool, shaded place right away.", "उन्हें तुरंत ठंडी, छाँव वाली जगह ले जाएँ।"],
      ["Put cold water on as much skin as you can, and fan them.", "जितनी हो सके उतनी त्वचा पर ठंडा पानी डालें और पंखा करें।"],
      ["If they are fully awake, give them water. Give nothing to drink to someone who has fainted or is confused.", "पूरी तरह होश में हों तो पानी दें। बेहोश या उलझन में हों तो कुछ न पिलाएँ।"],
      ["Keep cooling them until help comes.", "मदद आने तक ठंडा करते रहें।"],
      ["To prevent it, stay out of the sun from 12 to 3 pm, and drink water even when you aren't thirsty.", "बचाव के लिए 12 से 3 बजे तक धूप से दूर रहें और प्यास न हो तब भी पानी पिएँ।"]] },
  // Lightning: National Disaster Management Authority do's and don'ts, as printed by the Free Press Journal. Flood: National Centre for Disease Control, floods advisory. Both read on 27 December 2026.
  storm: { name: ["Storm and lightning", "तूफ़ान और बिजली"],
    now: ["If someone is struck, call 112 or 108. It is safe to touch them. If they aren't breathing, start CPR if you know how.",
      "किसी पर बिजली गिरे तो 112 या 108 पर फ़ोन करें। उन्हें छूना सुरक्षित है। साँस न चल रही हो और आपको आता हो तो CPR शुरू करें।"],
    steps: [["Go inside a proper building, or a car with a hard roof and the windows up. A tin shed is not safe.", "पक्की इमारत में जाएँ, या पक्की छत वाली गाड़ी में शीशे बंद करके बैठें। टिन का शेड सुरक्षित नहीं है।"],
      ["Stay away from trees, poles, wires, metal fences and water.", "पेड़, खंभे, तार, लोहे की बाड़ और पानी से दूर रहें।"],
      ["Indoors, unplug appliances and keep away from windows. Don't bathe or use running water.", "अंदर बिजली के सामान का प्लग निकालें और खिड़कियों से दूर रहें। न नहाएँ, न नल का पानी चलाएँ।"],
      ["Stay in for 30 minutes after the last thunder or lightning.", "आख़िरी गरज या चमक के बाद 30 मिनट तक अंदर रहें।"]] },
  flood: { name: ["Flood water", "बाढ़ का पानी"],
    now: ["If water is rising around you, move to higher ground now and call 112. Don't wait to save your things.",
      "आसपास पानी बढ़ रहा हो तो अभी ऊँची जगह जाएँ और 112 पर फ़ोन करें। सामान बचाने के लिए न रुकें।"],
    steps: [["Don't walk or drive through flood water. About 15 cm is enough to lose control of a vehicle.", "बाढ़ के पानी में न चलें, न गाड़ी चलाएँ। लगभग 15 सेमी पानी में भी गाड़ी बेक़ाबू हो सकती है।"],
      ["Keep away from electric poles and fallen wires. Don't touch electrical things when you are wet or standing in water.", "बिजली के खंभों और गिरे तारों से दूर रहें। गीले हों या पानी में खड़े हों तो बिजली का सामान न छुएँ।"],
      ["Don't drink flood water, cook with it or brush your teeth with it. Boil clean water for 1 minute first.", "बाढ़ का पानी न पिएँ, न उससे खाना बनाएँ, न दाँत साफ़ करें। साफ़ पानी भी 1 मिनट खौलाकर पिएँ।"],
      ["Throw away food that flood water has touched.", "जिस खाने को बाढ़ का पानी लगा हो, उसे फेंक दें।"],
      ["See a doctor quickly for a snake or animal bite.", "साँप या जानवर के काटने पर तुरंत डॉक्टर के पास जाएँ।"]] },
  water: { name: ["Unsafe water", "गंदा पानी"],
    now: ["See a doctor today for severe vomiting, diarrhoea or a high fever. Call 108 or 112 if someone is too weak to drink or stand.",
      "तेज़ उल्टी, दस्त या तेज़ बुखार हो तो आज ही डॉक्टर को दिखाएँ। कोई पानी पीने या खड़े होने लायक न हो तो 108 या 112 पर फ़ोन करें।"],
    steps: [["If tap water smells, looks or tastes wrong, don't drink it, cook with it or brush your teeth with it.", "नल के पानी की गंध, रंग या स्वाद अलग हो तो उसे न पिएँ, न उससे खाना बनाएँ, न दाँत साफ़ करें।"],
      ["If it is cloudy, first pour it through a clean cloth. Then keep it at a rolling boil for 1 minute, or 3 minutes in the mountains above 2,000 m.", "पानी मटमैला हो तो पहले साफ़ कपड़े से छानें। फिर 1 मिनट तक अच्छी तरह खौलाएँ। 2,000 मीटर से ऊँचे पहाड़ों में 3 मिनट।"],
      ["Let it cool, and keep it in a clean container with a lid.", "ठंडा होने दें और साफ़, ढके बर्तन में रखें।"],
      ["Boiling does not remove fuel or chemicals. If the water smells of them, use bottled water.", "उबालने से तेल या रसायन नहीं हटते। ऐसी गंध हो तो बोतल का पानी लें।"],
      ["Tell your neighbours and the city water office, and report it here with one photo.", "पड़ोसियों और जल विभाग को बताएँ, और यहाँ एक फ़ोटो से रिपोर्ट करें।"]] },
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
