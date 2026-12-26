// A button for things that can't be undone: it fills while held and acts only when full. Letting go early cancels.
import { useEffect, useRef, useState, type ReactNode } from "react";

const HOLD_MS = 1200;

export default function HoldButton({ children, hint, onDone, disabled }: { children: ReactNode; hint: string; onDone: () => void; disabled?: boolean }) {
  const timer = useRef(0);
  const [held, setHeld] = useState(false);
  const [told, setTold] = useState(false); // a short tap shows how it works
  const start = () => {
    if (disabled || timer.current) return;
    setHeld(true);
    timer.current = window.setTimeout(() => { timer.current = 0; setHeld(false); onDone(); }, HOLD_MS);
  };
  const stop = () => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = 0;
    setHeld(false);
    setTold(true);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  return (
    <span className="holdbox">
      <button type="button" className={held ? "hold on" : "hold"} disabled={disabled} style={{ ["--hold" as string]: `${HOLD_MS}ms` }}
        onPointerDown={(e) => { if (e.button === 0) start(); }} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); start(); } }} onKeyUp={stop} onBlur={stop}>
        <span>{children}</span><span className="full" aria-hidden="true">{children}</span>
      </button>
      <small className={told ? "note told" : "note"} role="status">{hint}</small>
    </span>
  );
}
