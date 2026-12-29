// The top of a page: words over a real photo, with the haze of the chosen hour drawn on it.
import { useEffect, useImperativeHandle, useRef, type ReactNode, type Ref } from "react";
import type { Lang } from "../api";
import { SHOTS, lightAt, startHaze, thickness, type Air } from "../haze";

export type ViewHandle = { picture: (w: number, h: number) => HTMLCanvasElement | null };
type Props = Air & { photo: keyof typeof SHOTS; lang: Lang; title: ReactNode; children?: ReactNode; foot?: ReactNode; className?: string; ref?: Ref<ViewHandle> };

const CREDIT: Record<keyof typeof SHOTS, [string, string]> = {
  tree: ["The haze is drawn from the PM2.5 number of the hour. This tree is a computer picture, not a live camera.",
    "धुंध उस घंटे के PM2.5 से बनती है। यह पेड़ कंप्यूटर से बनी तस्वीर है, लाइव कैमरा नहीं।"],
  campus: ["Gautam Buddha University, Greater Noida. Photo: Him2586, CC BY-SA 3.0. The haze is drawn from the PM2.5 number, this is not a live camera.",
    "गौतम बुद्ध विश्वविद्यालय, ग्रेटर नोएडा। फ़ोटो: Him2586, CC BY-SA 3.0. धुंध PM2.5 से बनाई गई है, यह लाइव कैमरा नहीं है।"],
  smoke: ["Waste burning by a road in North 24 Parganas. Photo: Biswarup Ganguly, CC BY 3.0. An example, not a report.",
    "उत्तर 24 परगना में सड़क किनारे जलता कचरा। फ़ोटो: Biswarup Ganguly, CC BY 3.0. यह उदाहरण है, रिपोर्ट नहीं।"],
};

export default function View({ photo, pm, hour, lang, title, children, foot, className = "", ref }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const field = useRef<ReturnType<typeof startHaze> | null>(null);
  useEffect(() => {
    field.current = startHaze(canvas.current!, photo, { pm, hour });
    return () => field.current?.stop();
  }, [photo]); // eslint-disable-line react-hooks/exhaustive-deps -- the next effect sends every later change
  useEffect(() => { field.current?.set({ pm, hour }); }, [pm, hour]);
  useImperativeHandle(ref, () => ({ picture: (w, h) => field.current?.picture(w, h) ?? null }), []);

  const { night } = lightAt(hour), shot = SHOTS[photo];
  return (
    <section className={`view ${night > 0.5 ? "night " : ""}${className}`}>
      <picture>
        {shot.tall && <source media="(max-aspect-ratio: 1/1)" srcSet={shot.tall.src} />}
        <img src={shot.small} srcSet={`${shot.small} 900w, ${shot.src} 1800w`} sizes="100vw" alt="" fetchPriority="high"
          style={{ objectPosition: `${shot.focus[0] * 100}% ${shot.focus[1] * 100}%`, filter: `brightness(${1 - night * 0.75}) contrast(${1 - thickness(pm) * 0.6})` }} />
      </picture>
      <canvas ref={canvas} aria-hidden="true" />
      <div className="wrap">
        <div className="words"><h1>{title}</h1>{children}</div>
        {!foot && <p className="credit">{CREDIT[photo][lang === "hi" ? 1 : 0]}</p>}
      </div>
      {foot && <div className="viewfoot">{foot}<p className="credit wrap">{CREDIT[photo][lang === "hi" ? 1 : 0]}</p></div>}
    </section>
  );
}
