// A row of tabs or links with one underline that glides to the chosen one.
import { useLayoutEffect, useRef, type ReactNode } from "react";

export default function Tabs({ label, children, nav = false, className = "tabs" }: { label: string; children: ReactNode; nav?: boolean; className?: string }) {
  const row = useRef<HTMLElement>(null);
  const line = useRef<HTMLElement>(null);
  // Measured after every render, because the words change with the language and the choice.
  useLayoutEffect(() => {
    const place = () => {
      const on = row.current?.querySelector<HTMLElement>("[aria-pressed='true'], [aria-current]"), bar = line.current;
      if (!bar) return;
      bar.style.opacity = on ? "1" : "0";
      if (on) bar.style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop + on.offsetHeight - 2}px) scaleX(${on.offsetWidth / 100})`;
    };
    place();
    const sizes = new ResizeObserver(place); // also when the font arrives
    if (row.current) for (const x of row.current.children) sizes.observe(x);
    return () => sizes.disconnect();
  });
  const Row = nav ? "nav" : "div";
  return <Row ref={row as never} className={`${className} glide`} role={nav ? undefined : "group"} aria-label={label}>{children}<i ref={line} aria-hidden="true" /></Row>;
}
