// A short tour of the main parts. Offered once on the first visit; can be opened again from the search box.
import { useEffect, useRef, useState } from "react";
import type { Lang } from "../api";

const KEY = "tour";
const STEPS: { find: string; title: [string, string]; text: [string, string] }[] = [
  { find: ".say", title: ["Say what you want to do", "बताइए क्या करना है"], text: ["Type or say an outing, like \"run at 6 pm\", and see how the air will be.", "जैसे \"शाम 6 बजे दौड़\" लिखें या बोलें और देखें हवा कैसी रहेगी।"] },
  { find: ".dock a[href='/plan'], .topnav a[href='/plan']", title: ["Find a better time", "सही समय चुनें"], text: ["Plan your day, or compare walking, cycling and a cab.", "दिन की योजना बनाएँ, या पैदल, साइकिल और कैब की तुलना करें।"] },
  { find: ".dock a[href='/act'], .topnav a[href='/act']", title: ["Report smoke, waste or bad water", "धुआँ, कचरा या गंदा पानी बताएँ"], text: ["One live photo is enough. You can follow it until it is solved.", "एक लाइव फ़ोटो काफ़ी है। ठीक होने तक आप देख सकते हैं।"] },
  { find: ".tools button", title: ["Jump anywhere", "कहीं भी जाएँ"], text: ["Search pages, reports and towns, or ask a question. On a computer, press Ctrl K.", "पेज, रिपोर्ट और शहर खोजें, या सवाल पूछें। कंप्यूटर पर Ctrl K दबाएँ।"] },
];

export default function Tour({ lang, home, run, onRun }: { lang: Lang; home: boolean; run: boolean; onRun: (run: boolean) => void }) {
  const i = lang === "hi" ? 1 : 0;
  const [offer, setOffer] = useState(false);
  const [at, setAt] = useState(0);
  const next = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!home || run || localStorage.getItem(KEY)) { setOffer(false); return; }
    const id = setTimeout(() => setOffer(true), 3500); // let the person see the page first
    return () => clearTimeout(id);
  }, [home, run]);

  const close = () => { localStorage.setItem(KEY, "seen"); setOffer(false); setAt(0); onRun(false); };

  useEffect(() => {
    if (!run) return;
    const spot = [...document.querySelectorAll<HTMLElement>(STEPS[at].find)].find((x) => x.offsetParent !== null || x.getClientRects().length);
    spot?.classList.add("toured");
    if (spot && !spot.closest(".dock, .top")) spot.scrollIntoView({ block: "center" }); else if (spot?.closest(".top")) window.scrollTo(0, 0);
    next.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => { spot?.classList.remove("toured"); window.removeEventListener("keydown", onKey); };
  }, [run, at, home]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!run && !offer) return null;
  const step = STEPS[at], last = at === STEPS.length - 1;
  return (
    <section className="tour" role="dialog" aria-label={i ? "परिचय" : "A short tour"}>
      {run ? <><h3>{step.title[i]}</h3><p aria-live="polite">{step.text[i]}</p></>
        : <><h3>{i ? "पहली बार आए हैं?" : "First time here?"}</h3><p>{i ? "चार मुख्य चीज़ें देखें। आधा मिनट लगेगा।" : "See the four main parts. It takes half a minute."}</p></>}
      <div className="row">
        {run ? <button ref={next} className="btn" onClick={() => (last ? close() : setAt(at + 1))}>{last ? (i ? "ठीक है" : "Done") : (i ? "आगे" : "Next")}</button>
          : <button className="btn" onClick={() => { setOffer(false); onRun(true); }}>{i ? "दिखाइए" : "Show me"}</button>}
        {!last && <button className="plain" onClick={close}>{i ? "नहीं, धन्यवाद" : run ? "Skip" : "No thanks"}</button>}
        {run && <span className="note">{at + 1} / {STEPS.length}</span>}
      </div>
    </section>
  );
}
