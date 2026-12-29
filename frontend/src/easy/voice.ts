// The voice of the picture view: recorded Hindi, so it works on every phone; other languages use the phone's own voice.
import type { Lang } from "../api";
import { hasVoice, speak } from "../speak";
import { wordsOf, type Key } from "./words";

const CLIPS = import.meta.glob<string>("./voice/*.mp3", { eager: true, query: "?url", import: "default" });
let player: HTMLAudioElement | null = null; // one player for everything: iPhones only let a player speak that was once started by a tap
let stopLast = () => {};

type Told = { onLine?: (n: number) => void; onEnd?: () => void; onBlocked?: () => void };

/** Say these lines one after another. `onBlocked` runs when the browser wants a tap first. Returns a function that stops it. */
export function tell(keys: Key[], lang: Lang, { onLine, onEnd, onBlocked }: Told = {}): () => void {
  stopLast();
  let live = true, stopVoice = () => {};
  const stop = stopLast = () => { if (!live) return; live = false; player?.pause(); stopVoice(); onEnd?.(); };
  const recorded = lang === "hi" || hasVoice(lang) !== "yes"; // better Hindi than silence
  const line = (n: number) => {
    if (!live) return;
    if (n >= keys.length) { stop(); return; }
    onLine?.(n);
    const clip = CLIPS[`./voice/${keys[n]}.mp3`], next = () => live && line(n + 1);
    if (!recorded || !clip) { stopVoice = speak(wordsOf(keys[n])[lang === "hi" ? 1 : 0], lang, () => setTimeout(next, 150)); return; }
    player ??= new Audio();
    player.onended = player.onerror = next;
    player.src = clip;
    player.play().catch((e: Error) => { if (live && e.name === "NotAllowedError") { stop(); onBlocked?.(); } });
  };
  line(0);
  return stop;
}
export const hush = () => stopLast();
