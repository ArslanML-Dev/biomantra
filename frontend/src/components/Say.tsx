// One box for a sentence, typed or spoken: "cricket at 5 with kids", "Pari Chowk jaana hai", "garbage burning near the gate".
import { useRef, useState, type FormEvent } from "react";
import type { Lang } from "../api";
import { MicIcon } from "../icons";

type Heard = { results: { [i: number]: { [j: number]: { transcript: string } }; length: number } };
type Listener = { lang: string; interimResults: boolean; onresult: (e: Heard) => void; onend: () => void; onerror: (e: { error: string }) => void; start: () => void; stop: () => void };
const Recognition = (window as unknown as Record<string, new () => Listener>).SpeechRecognition
  ?? (window as unknown as Record<string, new () => Listener>).webkitSpeechRecognition;

const TRY: [string, string][] = [["Cricket at 5 with kids", "बच्चों के साथ 5 बजे क्रिकेट"], ["When should I run?", "कब दौड़ूँ? दौड़ का समय"], ["To Pari Chowk", "परी चौक जाना है"], ["Garbage is burning", "कचरा जल रहा है"]];

export default function Say({ lang, onSay }: { lang: Lang; onSay: (words: string) => void }) {
  const hi = lang === "hi" ? 1 : 0;
  const [words, setWords] = useState("");
  const [hearing, setHearing] = useState(false);
  const [problem, setProblem] = useState("");
  const ear = useRef<Listener | null>(null);

  const go = (text: string) => { if (text.trim()) onSay(text.trim()); };
  const submit = (e: FormEvent) => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); go(words); };

  /** Words appear while the person speaks, and are sent when they stop. */
  const listen = () => {
    if (hearing) { ear.current?.stop(); return; }
    let said = "";
    const it = ear.current = new Recognition();
    it.lang = hi ? "hi-IN" : "en-IN";
    it.interimResults = true;
    it.onresult = (e) => { said = Array.from({ length: e.results.length }, (_, i) => e.results[i][0].transcript).join(" "); setWords(said); };
    it.onerror = (e) => setProblem(e.error === "not-allowed" ? (hi ? "माइक की अनुमति दें, या लिखें।" : "Allow the microphone, or type it.") : (hi ? "सुनाई नहीं दिया। फिर बोलें या लिखें।" : "I didn't catch that. Try again or type it."));
    it.onend = () => { setHearing(false); go(said); };
    setProblem("");
    setWords("");
    setHearing(true);
    it.start();
  };

  return (
    <div className="say">
      <form onSubmit={submit} role="search">
        <input value={words} maxLength={140} onChange={(e) => setWords(e.target.value)} enterKeyHint="go"
          aria-label={hi ? "आप क्या करना चाहते हैं?" : "What do you want to do?"}
          placeholder={hearing ? (hi ? "सुन रहे हैं…" : "Listening…") : hi ? "5 बजे क्रिकेट, ठीक रहेगा?" : "Cricket at 5, is it okay?"} />
        {Recognition && <button type="button" className={hearing ? "mic on" : "mic"} onClick={listen} aria-pressed={hearing} aria-label={hi ? "बोलकर बताएँ" : "Speak"}><MicIcon /></button>}
        <button className="btn">{hi ? "देखें" : "Check"}</button>
      </form>
      {problem && <p role="alert">{problem}</p>}
      <div className="try">{TRY.map((t) => <button key={t[0]} onClick={() => { setWords(t[hi]); go(t[hi]); }}>{t[hi]}</button>)}</div>
    </div>
  );
}
