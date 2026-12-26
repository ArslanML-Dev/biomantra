// A box to choose one end of a trip or a centre to search around: type a place, or use where the phone is.
import { useEffect, useRef, useState } from "react";
import type { Lang } from "../api";
import { PlaceIcon } from "../icons";
import { whereAmI } from "../near";
import { CAMPUS, placeLabel, type Place } from "../places";
import { findSpots } from "../routes";

type Props = { label: string; lang: Lang; spot: Place | null; onSpot: (p: Place) => void; hint?: string };

export default function SpotPicker({ label, lang, spot, onSpot, hint }: Props) {
  const hi = lang === "hi";
  const [words, setWords] = useState("");
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<Place[] | null>(null);
  const [error, setError] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { setWords(spot ? placeLabel(spot, hi) : ""); }, [spot, hi]);

  useEffect(() => {
    setFound(null);
    setError("");
    if (!open || words.trim().length < 3 || (spot && words === placeLabel(spot, hi))) return;
    const stop = new AbortController();
    const id = setTimeout(() => {
      findSpots(words.trim(), CAMPUS, stop.signal).then(setFound)
        .catch(() => !stop.signal.aborted && setError(hi ? "खोज अभी नहीं चल रही। फिर कोशिश करें।" : "Search isn't working right now. Please try again."));
    }, 350);
    return () => { clearTimeout(id); stop.abort(); };
  }, [words, open]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (p: Place) => { onSpot(p); setOpen(false); (document.activeElement as HTMLElement | null)?.blur(); };
  const mine = async () => {
    setError("");
    try { pick({ name: "Where I am", hi: "जहाँ मैं हूँ", ...await whereAmI() }); }
    catch { setError(hi ? "कृपया स्थान की अनुमति दें।" : "Please allow location access, then try again."); }
  };
  return (
    <div className="spot" ref={box} onBlur={(e) => { if (!box.current?.contains(e.relatedTarget)) { setOpen(false); if (spot) setWords(placeLabel(spot, hi)); } }} onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
      <label>{label}<input type="search" value={words} maxLength={80} placeholder={hint} onFocus={(e) => { setOpen(true); e.target.select(); }} onChange={(e) => setWords(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && found?.[0]) { e.preventDefault(); pick(found[0]); } }} /></label>
      {open && (
        <ul className="rows menu">
          {!found && <li><button type="button" onClick={() => void mine()}><strong><PlaceIcon />{hi ? "जहाँ मैं हूँ" : "Where I am now"}</strong></button></li>}
          {!found && spot?.name !== CAMPUS.name && <li><button type="button" onClick={() => pick(CAMPUS)}><strong>{placeLabel(CAMPUS, hi)}</strong></button></li>}
          {found?.map((p) => <li key={`${p.lat},${p.lon}`}><button type="button" onClick={() => pick(p)}><strong>{p.name}</strong>{p.region && <small>{p.region}</small>}</button></li>)}
          {found?.length === 0 && <li className="note">{hi ? "ऐसी कोई जगह नहीं मिली।" : "No place by that name in India."}</li>}
        </ul>
      )}
      {error && <p className="bad" role="alert">{error}</p>}
    </div>
  );
}
