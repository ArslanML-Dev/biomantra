// The search bar for the place the page is about: any village, town or street in India, a place used before, or where the phone is.
import { useEffect, useRef, useState } from "react";
import type { Lang } from "../api";
import { LocateIcon, PlaceIcon } from "../icons";
import { whereAmI } from "../near";
import { MAX_PLACES, SUGGESTED, choosePlace, findPlaces, placeLabel, samePlace, savePlaces, savedPlaces, type Place } from "../places";

type Props = { lang: Lang; place: Place; onPlace: (place: Place) => void; label?: string };

export default function PlacePicker({ lang, place, onPlace, label }: Props) {
  const hi = lang === "hi";
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState(""); // what is typed; the box shows the place itself while it is closed
  const [found, setFound] = useState<Place[] | null>(null);
  const [error, setError] = useState("");
  const [finding, setFinding] = useState(false);
  const box = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);

  // Search 300 ms after the last key, and drop answers to older words.
  useEffect(() => {
    setFound(null);
    setError("");
    if (words.trim().length < 2) return;
    const stop = new AbortController();
    const id = setTimeout(() => {
      findPlaces(words.trim(), hi, stop.signal).then((all) => !stop.signal.aborted && setFound(all))
        .catch(() => !stop.signal.aborted && setError(hi ? "खोज अभी नहीं चल रही। फिर कोशिश करें।" : "Search isn't working right now. Please try again."));
    }, 300);
    return () => { clearTimeout(id); stop.abort(); };
  }, [words, hi]);

  const close = () => { setOpen(false); setWords(""); };
  const pick = (next: Place) => { choosePlace(next); onPlace(next); setError(""); close(); input.current?.blur(); };
  /** Keep a searched place in the list; the oldest leaves when the list is full. */
  const add = (next: Place) => { savePlaces([...savedPlaces().filter((p) => !samePlace(p, next)), next].slice(-MAX_PLACES)); pick(next); };
  const mine = async () => {
    setError("");
    setFinding(true);
    try { pick({ name: "Where I am", hi: "मेरी जगह", ...await whereAmI() }); }
    catch { setError(hi ? "कृपया स्थान की अनुमति दें।" : "Please allow location access, then try again."); }
    setFinding(false);
  };
  const known = [...savedPlaces()].reverse();
  const offered = [...known, ...SUGGESTED.filter((s) => !known.some((p) => samePlace(p, s)))].filter((p) => !samePlace(p, place)).slice(0, 5);
  const list = found ?? (words.trim().length < 2 ? offered : []);

  return (
    <div className="picker" ref={box} onBlur={(e) => { if (!box.current?.contains(e.relatedTarget)) close(); }} onKeyDown={(e) => { if (e.key === "Escape") { close(); input.current?.blur(); } }}>
      <label htmlFor="place">{label ?? (hi ? "अपना गाँव, शहर या मोहल्ला खोजें" : "Search your village, town or city")}</label>
      <div className="searchbar">
        <PlaceIcon />
        <input id="place" ref={input} type="search" autoComplete="off" enterKeyHint="search" maxLength={60} value={open ? words : placeLabel(place, hi)} aria-expanded={open}
          placeholder={hi ? "भारत में कहीं भी" : "Anywhere in India"} onFocus={() => setOpen(true)} onChange={(e) => { setOpen(true); setWords(e.target.value); }}
          onKeyDown={(e) => { if (e.key === "Enter" && found?.[0]) { e.preventDefault(); add(found[0]); } }} />
        <button type="button" onClick={() => void mine()} disabled={finding} aria-label={hi ? "जहाँ मैं हूँ" : "Use where I am"} title={hi ? "जहाँ मैं हूँ" : "Use where I am"}><LocateIcon /><span>{finding ? (hi ? "देख रहे हैं…" : "Finding…") : hi ? "मेरी जगह" : "My location"}</span></button>
      </div>
      {open && (list.length > 0 || found) && (
        <ul className="rows menu" aria-live="polite">
          {list.map((p) => <li key={`${p.lat},${p.lon}`}><button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => add(p)}><strong>{placeLabel(p, hi)}</strong>{p.region && <small>{p.region}</small>}</button></li>)}
          {found?.length === 0 && <li className="note">{hi ? "ऐसी कोई जगह नहीं मिली। पास का शहर लिखें।" : "No place by that name. Try the nearest town."}</li>}
        </ul>
      )}
      {error && <p className="bad" role="alert">{error}</p>}
    </div>
  );
}
