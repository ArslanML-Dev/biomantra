// Toasts: short messages that confirm an action, then fade away (screen readers hear them via aria-live).
import { createContext, useCallback, useContext, useState, type ReactNode } from "react";

type Tone = "good" | "warn" | "bad" | "info";
type Undo = { label: string; run: () => void };
type Toast = { id: number; text: string; tone: Tone; undo?: Undo };
const ToastContext = createContext<(text: string, tone?: Tone, undo?: Undo) => void>(() => undefined);

/** Show a toast from any component: const toast = useToast(); toast("Saved", "good"). */
export const useToast = () => useContext(ToastContext);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const show = useCallback((text: string, tone: Tone = "info", undo?: Undo) => {
    const id = Date.now() + Math.random();
    setToasts((list) => [...list.slice(-2), { id, text, tone, undo }]);
    setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), undo ? 7000 : 4200);
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toasts" aria-live="polite" role="status">
        {toasts.map((t) => <div key={t.id} className={`toast ${t.tone}`}>{t.text}{t.undo && <button onClick={() => { t.undo!.run(); setToasts((list) => list.filter((x) => x.id !== t.id)); }}>{t.undo.label}</button>}</div>)}
      </div>
    </ToastContext.Provider>
  );
}
