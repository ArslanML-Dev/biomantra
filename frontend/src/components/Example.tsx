// Shown while there are no reports: an example report that goes through its five steps, clearly marked as an example.
import type { Lang } from "../api";
import { STEPS } from "./ReportSteps";

const NOTES: [string, string][] = [
  ["Someone takes one photo at the spot. The place and time come along.", "कोई उसी जगह एक फ़ोटो लेता है। जगह और समय साथ जाते हैं।"],
  ["It has to be new, from here, and show the problem. A person checks everything except waste. Others can tap I see it too.", "फ़ोटो नई, यहीं की और समस्या की होनी चाहिए। कचरे को छोड़ बाकी फ़ोटो कोई व्यक्ति जाँचता है। बाकी लोग \"मुझे भी दिखा\" दबा सकते हैं।"],
  ["Staff pick a team and a due date, or plan a clean-up day you can join.", "स्टाफ़ टीम और तारीख़ तय करता है, या सफ़ाई का दिन रखता है जिसमें आप आ सकते हैं।"],
  ["The team says it is done. The report still stays open.", "टीम बताती है कि काम हो गया। रिपोर्ट फिर भी खुली रहती है।"],
  ["Only a photo from the same spot, with the problem gone, closes it.", "उसी जगह की फ़ोटो, जिसमें समस्या न हो, तभी रिपोर्ट बंद होती है।"],
];

export default function Example({ step, onStep, lang }: { step: number; onStep: (step: number) => void; lang: Lang }) {
  const i = lang === "hi" ? 1 : 0;
  return (
    <section className="example">
      <h2>{i ? "रिपोर्ट के साथ क्या होता है" : "What happens to a report"}</h2>
      <p className="note">{i ? "यह एक उदाहरण है, असली रिपोर्ट नहीं। कोई चरण दबाएँ और ऊपर धुआँ छँटते देखें।" : "This is an example, not a real report. Tap a step and watch the smoke above clear."}</p>
      <ol>
        {STEPS.map((s, n) => (
          <li key={s[0]}><button aria-current={n + 1 === step ? "step" : undefined} className={n < step ? "y" : ""} onClick={() => onStep(n + 1)}>
            <i aria-hidden="true" /><strong>{s[i]}</strong><span>{NOTES[n][i]}</span></button></li>
        ))}
      </ol>
    </section>
  );
}
