// Reads a short text aloud with the voice built into the browser. Hidden where there is none (the Android app).
import { useEffect, useState } from "react";
import type { Lang } from "../api";
import { SoundIcon } from "../icons";

export default function Listen({ text, lang }: { text: string; lang: Lang }) {
  const [on, setOn] = useState(false);
  const voice = typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
  useEffect(() => () => voice?.cancel(), [voice, text]);
  if (!voice) return null;
  const toggle = () => {
    voice.cancel();
    if (on) { setOn(false); return; }
    const words = new SpeechSynthesisUtterance(text.replace(/µg\/m³/g, lang === "hi" ? "माइक्रोग्राम" : "micrograms"));
    words.lang = lang === "hi" ? "hi-IN" : "en-IN";
    words.onend = words.onerror = () => setOn(false);
    voice.speak(words);
    setOn(true);
  };
  return <button className="plain" onClick={toggle} aria-pressed={on}><SoundIcon />{on ? (lang === "hi" ? "रोकें" : "Stop") : lang === "hi" ? "सुनें" : "Listen"}</button>;
}
