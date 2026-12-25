// The top of a page: big words over the dust field.
import { useEffect, useRef, type ReactNode } from "react";
import { startDust, type Spot } from "../dust";
import { useTheme } from "../theme";

type Props = { bad: number; spots?: Spot[]; deep?: boolean; title: ReactNode; children?: ReactNode; className?: string };
const NO_SPOTS: Spot[] = [];

export default function Stage({ bad, spots = NO_SPOTS, deep = false, title, children, className = "" }: Props) {
  const stage = useRef<HTMLElement>(null), canvas = useRef<HTMLCanvasElement>(null), words = useRef<HTMLDivElement>(null);
  const field = useRef<ReturnType<typeof startDust> | null>(null);
  const onDark = useTheme().theme === "dark" || deep;
  const scene = { bad, spots, onDark };

  useEffect(() => {
    field.current = startDust(canvas.current!, stage.current!, words.current!, scene);
    return () => field.current?.stop();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- the next effect sends every later change

  useEffect(() => { field.current?.set(scene); }, [bad, spots, onDark]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section ref={stage} className={`stage ${deep ? "deep" : ""} ${className}`}>
      <canvas ref={canvas} aria-hidden="true" />
      <div className="wrap"><div ref={words}><h1>{title}</h1>{children}</div></div>
    </section>
  );
}
