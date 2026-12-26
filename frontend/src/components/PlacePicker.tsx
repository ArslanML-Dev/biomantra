// Pick the place the page is about: the campus, a saved place, where you are, or any place in India by name.
import { useEffect, useState } from "react";
import { Geolocation } from "@capacitor/geolocation";
import type { Lang } from "../api";
import { CAMPUS, MAX_PLACES, choosePlace, placeLabel, samePlace, savePlaces, savedPlaces, searchPlaces, type Place } from "../places";

type Props = { lang: Lang; place: Place; onPlace: (place: Place) => void };

export default function PlacePicker({ lang, place, onPlace }: Props) {
  const hi = lang === "hi";
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState("");
  const [found, setFound] = useState<Place[] | null>(null);
  const [error, setError] = useState("");

  // Search 300 ms after the last key, and drop answers to older words.
  useEffect(() => {
    setFound(null);
    setError("");
    if (words.trim().length < 2) return;
    const stop = new AbortController();
    const id = setTimeout(() => {
      searchPlaces(words.trim(), hi, stop.signal).then(setFound)
        .catch(() => !stop.signal.aborted && setError(hi ? "खोज अभी नहीं चल रही। फिर कोशिश करें।" : "Search isn't working right now. Please try again."));
    }, 300);
    return () => { clearTimeout(id); stop.abort(); };
  }, [words, hi]);

  const pick = (next: Place) => { choosePlace(next); onPlace(next); setOpen(false); setWords(""); setError(""); };
  /** Keep a searched place in the list; the oldest leaves when the list is full. */
  const add = (next: Place) => {
    const rest = savedPlaces().filter((p) => !samePlace(p, next));
    if (!samePlace(next, CAMPUS)) savePlaces([...rest, next].slice(-MAX_PLACES));
    pick(next);
  };
  const useMine = async () => {
    setError("");
    try {
      const { coords } = await Geolocation.getCurrentPosition({ timeout: 15000 });
      pick({ name: "Where I am", hi: "मेरी जगह", lat: coords.latitude, lon: coords.longitude });
    } catch { setError(hi ? "कृपया स्थान की अनुमति दें।" : "Please allow location access, then try again."); }
  };

  return (
    <div className="picker" onKeyDown={(e) => { if (e.key === "Escape") setOpen(false); }}>
      <button className="plain" aria-expanded={open} onClick={() => setOpen(!open)}>
        {placeLabel(place, hi)}<span className="note">{hi ? "जगह बदलें" : "Change place"}</span></button>
      {open && (
        <div className="pickbox">
          <label>{hi ? "शहर या इलाका" : "City, town or area in India"}
            <input type="search" autoFocus value={words} maxLength={60} onChange={(e) => setWords(e.target.value)} placeholder={hi ? "जैसे वाराणसी" : "For example, Varanasi"} /></label>
          {error && <p className="bad" role="alert">{error}</p>}
          <ul className="rows" aria-live="polite">
            {words.trim().length < 2 ? (
              <>
                <li><button onClick={() => void useMine()}><strong>{hi ? "जहाँ मैं हूँ" : "Where I am now"}</strong></button></li>
                {[CAMPUS, ...savedPlaces()].filter((p) => !samePlace(p, place)).map((p) => (
                  <li key={`${p.lat},${p.lon}`}><button onClick={() => pick(p)}><strong>{placeLabel(p, hi)}</strong>{p.region && <small>{p.region}</small>}</button></li>
                ))}
              </>
            ) : found?.map((p) => (
              <li key={`${p.lat},${p.lon}`}><button onClick={() => add(p)}><strong>{p.name}</strong>{p.region && <small>{p.region}</small>}</button></li>
            ))}
          </ul>
          {found?.length === 0 && <p>{hi ? "ऐसी कोई जगह नहीं मिली। पास का शहर लिखें।" : "No place by that name. Try the nearest town."}</p>}
        </div>
      )}
    </div>
  );
}
