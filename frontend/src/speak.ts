// Reads text aloud with the voice built into the phone or browser, in the language the person chose.
import type { Lang } from "./api";
import { spoken, tongue, translate, voiceTag } from "./tongue";

const synth = typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;
synth?.getVoices(); // some browsers fill the list only after the first ask

/** "none": no speech here at all. "missing": no voice for this language. "yes": there is one, or the browser hasn't said yet. */
export function hasVoice(lang: Lang): "yes" | "missing" | "none" {
  if (!synth) return "none";
  const all = synth.getVoices();
  return !tongue() || !all.length || all.some((v) => v.lang.toLowerCase().startsWith(spoken(lang))) ? "yes" : "missing";
}

/** Say `text` (English or Hindi; it is translated if an extra language is chosen). `onEnd` runs once when it finishes,
 *  fails or is replaced by something else. Returns a function that stops it. */
export function speak(text: string, lang: Lang, onEnd: () => void = () => undefined): () => void {
  let over = false;
  const end = () => { if (!over) { over = true; onEnd(); } };
  if (!synth || hasVoice(lang) !== "yes") { end(); return end; }
  const words = new SpeechSynthesisUtterance(translate(text).replace(/µg\/m³/g, spoken(lang) === "hi" ? "माइक्रोग्राम" : spoken(lang) === "en" ? "micrograms" : ""));
  words.lang = voiceTag(lang);
  const mine = synth.getVoices().find((v) => v.lang.toLowerCase().startsWith(spoken(lang)));
  if (tongue() && mine) words.voice = mine;
  words.onend = words.onerror = end;
  synth.cancel();
  synth.speak(words);
  return () => { if (!over) synth.cancel(); end(); };
}
