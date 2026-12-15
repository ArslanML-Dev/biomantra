// "Ask Bio Mantra": a floating chat assistant (Gemini on the server, offline FAQ without a key).
// It knows tomorrow's forecast from this device's last loaded forecast, and how the app works.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, cachedForecast, factsOf, type ChatTurn, type Lang } from "../api";
import { t } from "../i18n";
import { CloseIcon, SendIcon, SparkIcon } from "../icons";

const SUGGESTIONS = {
  en: ["Can I go for a run tomorrow?", "Why is the air like this?", "How do I earn points?", "How are photos verified?"],
  hi: ["क्या मैं कल दौड़ने जा सकता हूँ?", "हवा ऐसी क्यों है?", "अंक कैसे मिलते हैं?", "फ़ोटो कैसे जाँची जाती है?"],
};

export default function Assistant({ lang }: { lang: Lang }) {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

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
      setOffline(reply.source === "offline");
      setTurns((all) => [...all, { role: "assistant", text: reply.answer }]);
    } catch (e) {
      setTurns((all) => [...all, { role: "assistant", text: (e as Error).message }]);
    } finally {
      setBusy(false);
    }
  };

  const onSubmit = (e: FormEvent) => { e.preventDefault(); void send(draft); };

  return (
    <>
      <button className={open ? "fab hidden" : "fab"} onClick={() => setOpen(true)} aria-label={t(lang, "ask")}>
        <SparkIcon /><span>{t(lang, "ask")}</span>
      </button>
      {open && (
        <div className="sheet-backdrop" onClick={() => setOpen(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-label={t(lang, "ask")} onClick={(e) => e.stopPropagation()}>
            <header className="sheet-head">
              <div className="ai-avatar"><SparkIcon /></div>
              <div><strong>{t(lang, "ask")}</strong>
                <small>{offline ? "Offline FAQ" : "Gemini · " + (lang === "hi" ? "कल के पूर्वानुमान पर आधारित" : "grounded on tomorrow's forecast")}</small></div>
              <button className="iconbtn" onClick={() => setOpen(false)} aria-label="Close"><CloseIcon /></button>
            </header>
            <div className="msgs" ref={list} aria-live="polite">
              <div className="msg assistant">{t(lang, "askIntro")}</div>
              {turns.map((m, i) => <div key={i} className={`msg ${m.role}`}>{m.text}</div>)}
              {busy && <div className="msg assistant typing" aria-label="typing"><i /><i /><i /></div>}
              {!turns.length && (
                <div className="suggest">
                  {SUGGESTIONS[lang].map((s) => <button key={s} onClick={() => void send(s)}>{s}</button>)}
                </div>
              )}
            </div>
            <form className="composer" onSubmit={onSubmit}>
              <input ref={input} value={draft} maxLength={400} onChange={(e) => setDraft(e.target.value)}
                placeholder={t(lang, "askHint")} aria-label={t(lang, "askHint")} />
              <button className="send" disabled={!draft.trim() || busy} aria-label="Send"><SendIcon /></button>
            </form>
            <p className="sheet-note">{t(lang, "aiNote")}</p>
          </div>
        </div>
      )}
    </>
  );
}
