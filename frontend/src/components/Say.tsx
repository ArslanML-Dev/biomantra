// One box for a sentence, typed or spoken: "cricket at 5 with kids", "Pari Chowk jaana hai", "garbage burning near the gate".
import { useState, type FormEvent } from "react";
import type { Lang } from "../api";
import { canHear, useEar } from "../ear";
import { MicIcon } from "../icons";

const TRY: [string, string][] = [["Cricket at 5 with kids", "बच्चों के साथ 5 बजे क्रिकेट"], ["When should I run?", "कब दौड़ूँ? दौड़ का समय"], ["To Pari Chowk", "परी चौक जाना है"], ["Garbage is burning", "कचरा जल रहा है"]];

export default function Say({ lang, onSay }: { lang: Lang; onSay: (words: string) => void }) {
  const hi = lang === "hi" ? 1 : 0;
  const [words, setWords] = useState("");
  const go = (text: string) => { if (text.trim()) onSay(text.trim()); };
  const submit = (e: FormEvent) => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); go(words); };

  /** The sentence is sent when the person stops speaking. */
  const { state, problem, listen } = useEar(lang, setWords, go);
  const hearing = state !== "off";

  return (
    <div className="say">
      <form onSubmit={submit} role="search">
        <input value={words} maxLength={140} onChange={(e) => setWords(e.target.value)} enterKeyHint="go"
          aria-label={hi ? "आप क्या करना चाहते हैं?" : "What do you want to do?"}
          placeholder={state === "writing" ? (hi ? "लिख रहे हैं…" : "Writing it down…") : hearing ? (hi ? "सुन रहे हैं…" : "Listening…") : hi ? "5 बजे क्रिकेट, ठीक रहेगा?" : "Cricket at 5, is it okay?"} />
        {canHear && <button type="button" className={hearing ? "mic on" : "mic"} onClick={listen} aria-pressed={hearing} aria-label={hi ? "बोलकर बताएँ" : "Speak"}><MicIcon /></button>}
        <button className="btn">{hi ? "देखें" : "Check"}</button>
      </form>
      {problem && <p role="alert">{problem}</p>}
      <div className="try">{TRY.map((t) => <button key={t[0]} onClick={() => { setWords(t[hi]); go(t[hi]); }}>{t[hi]}</button>)}</div>
    </div>
  );
}
