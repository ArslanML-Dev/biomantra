// "Ask Bio Mantra": a chat panel opened from the header (Gemini on the server, offline FAQ without a key).
// It knows tomorrow's forecast from this device's last loaded forecast, and how the app works.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, cachedForecast, factsOf, type ChatTurn, type Lang } from "../api";
import { t } from "../i18n";
import Listen from "./Listen";
import { canHear, useEar } from "../ear";
import { CloseIcon, MicIcon, SendIcon } from "../icons";

const SUGGESTIONS = {
  en: ["Can I go for a run tomorrow?", "Why is the air like this?", "How do I earn points?", "How are photos verified?"],
  hi: ["क्या मैं कल दौड़ने जा सकता हूँ?", "हवा ऐसी क्यों है?", "अंक कैसे मिलते हैं?", "फ़ोटो कैसे जाँची जाती है?"],
};

export default function Assistant({ lang, open, first, onClose }: { lang: Lang; open: boolean; first: string; onClose: () => void }) {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (open && first) void send(first); }, [open, first]); // eslint-disable-line react-hooks/exhaustive-deps -- a question typed elsewhere is sent once, when the panel opens
  useEffect(() => { list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" }); }, [turns, busy]);

  /** Send a question with the forecast facts and the conversation so far. */
  const send = async (question: string) => {
    const q = question.trim();
    if (!q || busy) return;
    const history = turns;
    setTurns([...history, { role: "user", text: q }]);
    setDraft("");
    setBusy(true);
    const f = cachedForecast(lang);
    try {
      const reply = await api.ask(lang, q, f ? factsOf(f) : null, history);
      setTurns((all) => [...all, { role: "assistant", text: reply.answer }]);
    } catch (e) {
      setTurns((all) => [...all, { role: "assistant", text: (e as Error).message }]);
    } finally {
      setBusy(false);
    }
  };

  const { state, problem, listen } = useEar(lang, setDraft, (words) => void send(words));
  const onSubmit = (e: FormEvent) => { e.preventDefault(); void send(draft); };

  if (!open) return null;
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={t(lang, "ask")} onClick={(e) => e.stopPropagation()}>
        <header className="sheet-head">
          <h2>{t(lang, "ask")}</h2>
          <button className="close" onClick={onClose} aria-label={lang === "hi" ? "बंद करें" : "Close"}><CloseIcon /></button>
        </header>
        <div className="msgs" ref={list} aria-live="polite">
          <div className="msg assistant">{t(lang, "askIntro")}</div>
          {turns.map((m, i) => <div key={i} className={`msg ${m.role}`}>{m.text}{m.role === "assistant" && <Listen text={m.text} lang={lang} />}</div>)}
          {busy && <div className="msg assistant typing" aria-label="typing"><i /><i /><i /></div>}
          {!turns.length && (
            <div className="suggest">
              {SUGGESTIONS[lang].map((s) => <button key={s} onClick={() => void send(s)}>{s}</button>)}
            </div>
          )}
        </div>
        <form className="composer" onSubmit={onSubmit}>
          <input ref={input} value={draft} maxLength={400} onChange={(e) => setDraft(e.target.value)}
            placeholder={state === "writing" ? (lang === "hi" ? "लिख रहे हैं…" : "Writing it down…") : state === "hearing" ? (lang === "hi" ? "सुन रहे हैं…" : "Listening…") : t(lang, "askHint")} aria-label={t(lang, "askHint")} />
          {canHear && <button type="button" className={state === "off" ? "mic" : "mic on"} onClick={listen} aria-pressed={state !== "off"} aria-label={lang === "hi" ? "बोलकर बताएँ" : "Speak"}><MicIcon /></button>}
          <button className="send" disabled={!draft.trim() || busy} aria-label="Send"><SendIcon /></button>
        </form>
        {problem && <p className="note" role="alert">{problem}</p>}
        <p className="note">{t(lang, "aiNote")}</p>
      </div>
    </div>
  );
}
