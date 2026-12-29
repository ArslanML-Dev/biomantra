// Speech to text. The browser's own listener is used where there is one, because words appear while you speak.
// Everywhere else (Firefox, Brave, the Android app) a short recording goes to the server, which writes it down.
import { useEffect, useRef, useState } from "react";
import { api, type Lang } from "./api";
import { voiceTag } from "./tongue";

type Heard = { results: { [i: number]: { [j: number]: { transcript: string } }; length: number } };
type Listener = { lang: string; interimResults: boolean; onresult: (e: Heard) => void; onend: () => void; onerror: (e: { error: string }) => void; start: () => void; stop: () => void };
const own = window as unknown as Record<string, (new () => Listener) | undefined>;
const Recognition = own.SpeechRecognition ?? own.webkitSpeechRecognition;
const canRecord = !!navigator.mediaDevices?.getUserMedia && "MediaRecorder" in window;
export const canHear = !!Recognition || canRecord;

const RATE = 16000, LONGEST_MS = 18_000, QUIET_MS = 1600;
let recognitionFails = false; // Brave has the listener but it never works

/** 16-bit mono WAV, which the server can read whatever the browser recorded in. */
export function wav(sound: Float32Array): Blob {
  const view = new DataView(new ArrayBuffer(44 + sound.length * 2));
  const write = (at: number, s: string) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
  write(0, "RIFF"); view.setUint32(4, 36 + sound.length * 2, true); write(8, "WAVEfmt ");
  view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, RATE, true);
  view.setUint32(28, RATE * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
  write(36, "data"); view.setUint32(40, sound.length * 2, true);
  sound.forEach((v, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true));
  return new Blob([view], { type: "audio/wav" });
}

/** Record until `stop` is called, the person goes quiet, or time is up. Null when nothing was said. */
async function record(onStop: (stop: () => void) => void): Promise<Blob | null> {
  const mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const ctx = new AudioContext();
  try {
    const recorder = new MediaRecorder(mic), pieces: Blob[] = [], meter = ctx.createAnalyser(), level = new Float32Array(1024);
    ctx.createMediaStreamSource(mic).connect(meter);
    meter.fftSize = 1024;
    recorder.ondataavailable = (e) => pieces.push(e.data);
    const ended = new Promise((done) => { recorder.onstop = done; });
    const stop = () => { if (recorder.state !== "inactive") recorder.stop(); };
    let spoke = false, last = Date.now();
    const timer = setInterval(() => {
      meter.getFloatTimeDomainData(level);
      if (Math.hypot(...level) / Math.sqrt(level.length) > 0.015) { spoke = true; last = Date.now(); }
      else if (spoke && Date.now() - last > QUIET_MS) stop();
    }, 100), end = setTimeout(stop, LONGEST_MS);
    recorder.start();
    onStop(stop);
    await ended;
    clearInterval(timer);
    clearTimeout(end);
    if (!spoke) return null;
    const whole = await ctx.decodeAudioData(await new Blob(pieces, { type: recorder.mimeType }).arrayBuffer());
    const flat = new OfflineAudioContext(1, Math.ceil(whole.duration * RATE), RATE), source = flat.createBufferSource();
    source.buffer = whole;
    source.connect(flat.destination);
    source.start();
    return wav((await flat.startRendering()).getChannelData(0));
  } finally {
    mic.getTracks().forEach((t) => t.stop());
    void ctx.close();
  }
}

/** A microphone for a text box: `onWords` as words arrive, `onDone` with the whole sentence. */
export function useEar(lang: Lang, onWords: (words: string) => void, onDone: (words: string) => void) {
  const [state, setState] = useState<"off" | "hearing" | "writing">("off");
  const [problem, setProblem] = useState("");
  const stop = useRef<(() => void) | null>(null), latest = useRef({ onWords, onDone }), alive = useRef(true);
  latest.current = { onWords, onDone };
  useEffect(() => { alive.current = true; return () => { alive.current = false; stop.current?.(); }; }, []);
  const hi = lang === "hi";
  const say = { blocked: hi ? "माइक की अनुमति दें, या लिखें।" : "Allow the microphone, or type it.", missed: hi ? "सुनाई नहीं दिया। फिर बोलें या लिखें।" : "I didn't catch that. Try again or type it." };

  const byRecording = async () => {
    try {
      const sound = await record((s) => { stop.current = s; if (!alive.current) s(); });
      if (!alive.current) return;
      setState("writing");
      const said = sound ? (await api.hear(lang, sound)).text : "";
      if (!alive.current) return;
      if (said) { latest.current.onWords(said); latest.current.onDone(said); } else setProblem(say.missed);
    } catch (e) {
      if (alive.current) setProblem((e as Error).name === "NotAllowedError" ? say.blocked : say.missed);
    } finally {
      if (alive.current) setState("off");
    }
  };

  const listen = () => {
    if (state !== "off") { stop.current?.(); return; }
    setProblem("");
    latest.current.onWords("");
    setState("hearing");
    if (!Recognition || recognitionFails) { void byRecording(); return; }
    let said = "", moved = false;
    const it = new Recognition();
    it.lang = voiceTag(lang);
    it.interimResults = true;
    it.onresult = (e) => { said = Array.from({ length: e.results.length }, (_, i) => e.results[i][0].transcript).join(" "); latest.current.onWords(said); };
    it.onerror = (e) => {
      if (canRecord && ["network", "service-not-allowed", "language-not-supported"].includes(e.error)) { recognitionFails = moved = true; void byRecording(); }
      else if (e.error !== "aborted") setProblem(e.error === "not-allowed" ? say.blocked : say.missed);
    };
    it.onend = () => { if (moved || !alive.current) return; setState("off"); if (said.trim()) latest.current.onDone(said.trim()); };
    stop.current = () => it.stop();
    it.start();
  };
  return { state, problem, listen };
}
