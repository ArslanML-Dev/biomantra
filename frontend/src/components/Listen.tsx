// Reads a short text aloud with the voice built into the browser. Hidden where there is none (the Android app).
import { useEffect, useRef, useState } from "react";
import type { Lang } from "../api";
import { SoundIcon } from "../icons";
import { hasVoice, speak } from "../speak";
import { useToast } from "./Toast";

export default function Listen({ text, lang }: { text: string; lang: Lang }) {
  const [on, setOn] = useState(false);
  const stop = useRef<(() => void) | null>(null);
  const toast = useToast();
  useEffect(() => () => stop.current?.(), [text]);
  if (hasVoice(lang) === "none") return null;
  const toggle = () => {
    if (on) { stop.current?.(); return; }
    if (hasVoice(lang) === "missing") { toast("This device has no voice for this language. You can add one in its text-to-speech settings."); return; }
    setOn(true);
    stop.current = speak(text, lang, () => setOn(false));
  };
  return <button className="plain" onClick={toggle} aria-pressed={on}><SoundIcon />{on ? (lang === "hi" ? "रोकें" : "Stop") : lang === "hi" ? "सुनें" : "Listen"}</button>;
}
