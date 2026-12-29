// A short tour of the main parts, opened from the footer or the search box.
import { useEffect, useRef, useState } from "react";
import type { Lang } from "../api";

const STEPS: { find: string; title: [string, string]; text: [string, string] }[] = [
  { find: ".picker", title: ["Pick your place", "अपनी जगह चुनें"], text: ["Search any village, town or city in India. Everything here is then about that place.", "भारत का कोई भी गाँव या शहर खोजें। फिर यहाँ सब कुछ उसी जगह का दिखेगा।"] },
  { find: ".dock a[href='/learn'], .topnav a[href='/learn']", title: ["Understand it", "समझें"], text: ["What the experts say about air, heat and water, in plain words. Paste a hard line and get it explained.", "हवा, गर्मी और पानी पर विशेषज्ञ क्या कहते हैं, आसान शब्दों में। कोई कठिन लाइन डालें और उसका मतलब जानें।"] },
  { find: ".dock a[href='/act'], .topnav a[href='/act']", title: ["Report what spoils your area", "जो आसपास बिगाड़ता है, बताएँ"], text: ["One live photo is enough. You can follow it until it is solved.", "एक लाइव फ़ोटो काफ़ी है। ठीक होने तक आप देख सकते हैं।"] },
  { find: ".tools button", title: ["Jump anywhere", "कहीं भी जाएँ"], text: ["Search pages, reports and towns, or ask a question. On a computer, press Ctrl K.", "पेज, रिपोर्ट और शहर खोजें, या सवाल पूछें। कंप्यूटर पर Ctrl K दबाएँ।"] },
];

export default function Tour({ lang, run, onRun }: { lang: Lang; run: boolean; onRun: (run: boolean) => void }) {
  const i = lang === "hi" ? 1 : 0;
  const [at, setAt] = useState(0);
  const next = useRef<HTMLButtonElement>(null);

  const close = () => { setAt(0); onRun(false); };

  useEffect(() => {
    if (!run) return;
    const spot = [...document.querySelectorAll<HTMLElement>(STEPS[at].find)].find((x) => x.offsetParent !== null || x.getClientRects().length);
    spot?.classList.add("toured");
    if (spot && !spot.closest(".dock, .top")) spot.scrollIntoView({ block: "center" }); else if (spot?.closest(".top")) window.scrollTo(0, 0);
    next.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => { spot?.classList.remove("toured"); window.removeEventListener("keydown", onKey); };
  }, [run, at]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!run) return null;
  const step = STEPS[at], last = at === STEPS.length - 1;
  return (
    <section className="tour" role="dialog" aria-label={i ? "परिचय" : "A short tour"}>
      <h3>{step.title[i]}</h3><p aria-live="polite">{step.text[i]}</p>
      <div className="row">
        <button ref={next} className="btn" onClick={() => (last ? close() : setAt(at + 1))}>{last ? (i ? "ठीक है" : "Done") : (i ? "आगे" : "Next")}</button>
        {!last && <button className="plain" onClick={close}>{i ? "छोड़ें" : "Skip"}</button>}
        <span className="note">{at + 1} / {STEPS.length}</span>
      </div>
    </section>
  );
}
