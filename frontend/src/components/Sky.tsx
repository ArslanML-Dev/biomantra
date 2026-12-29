// The top of every page without a photo: the sky at this hour in the air of the chosen place, and its sun (or moon) with the PM2.5 on it. `art` stands in front of the sun.
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { bandOf } from "../air";
import { categoryName } from "../i18n";
import { useNow } from "../now";
import { placeLabel } from "../places";
import Sun from "./Sun";

export default function Sky({ title, children, long, art, as: Title = "h1" }: { title?: ReactNode; children?: ReactNode; long?: boolean; art?: ReactNode; as?: "h1" | "h2" }) {
  const { place, pm, height, lang } = useNow();
  const hi = lang === "hi", band = pm === null ? "" : categoryName(lang, bandOf(pm).name);
  return (
    <section className={`sky${long ? " long" : ""}${art ? " tall" : ""}`}>
      <div className="wrap">
        <div className="words">{title && <Title>{title}</Title>}{children}</div>
      </div>
      {pm !== null && (
        <Link to="/air" className="disc" style={{ ["--height" as string]: height }}
          aria-label={hi ? `${placeLabel(place, true)} की हवा अभी: PM2.5 ${pm.toFixed(0)}, ${band}` : `Air now, ${placeLabel(place, false)}: PM2.5 ${pm.toFixed(0)}, ${band.toLowerCase()}`}>
          <Sun pm={pm} number={pm.toFixed(0)} label={band} />
        </Link>
      )}
      {art}
    </section>
  );
}
