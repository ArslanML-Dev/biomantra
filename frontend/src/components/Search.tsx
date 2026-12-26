// Search everything from any page (press /): pages, reports, a town's air, or a question for Ask Bio Mantra.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { api, type Hotspot, type Lang } from "../api";
import { understand } from "../ask";
import { CloseIcon } from "../icons";
import { choosePlace, searchPlaces, type Place } from "../places";
import { placeName, stepText } from "./ReportSteps";

const PAGES: { to: string; name: [string, string]; words: string }[] = [
  { to: "/", name: ["Today's air", "आज की हवा"], words: "home today now hour best time" },
  { to: "/plan", name: ["Plan my day", "दिन की योजना"], words: "plan schedule calendar dose mask run walk cricket योजना" },
  { to: "/go", name: ["Find the cleaner way", "साफ़ रास्ता"], words: "route way directions travel cab cycle commute leave रास्ता" },
  { to: "/air", name: ["Air right now: gases, UV and heat", "हवा अभी: गैसें, UV और गर्मी"], words: "aqi pm10 no2 ozone uv heat temperature compare" },
  { to: "/air?view=map", name: ["Air across India", "पूरे भारत की हवा"], words: "map india city cities cleanest worst नक्शा" },
  { to: "/act", name: ["Report smoke or waste", "धुआँ या कचरा बताएँ"], words: "report garbage waste dump burning kachra photo cleanup sapling points कचरा" },
  { to: "/reports", name: ["All reports", "सभी रिपोर्टें"], words: "reports map status clean followed रिपोर्ट" },
  { to: "/help", name: ["Trouble breathing, smoke or fire", "साँस की तकलीफ़, धुआँ या आग"], words: "help emergency 112 108 asthma inhaler ambulance fire sos मदद" },
  { to: "/near?what=hospital", name: ["Hospitals near me", "पास के अस्पताल"], words: "hospital doctor clinic aspatal near अस्पताल" },
  { to: "/near?what=chemist", name: ["Chemists near me", "पास की दवा दुकान"], words: "chemist pharmacy medicine dawa mask n95 दवा" },
  { to: "/near?what=park", name: ["Parks near me", "पास के पार्क"], words: "park garden पार्क" },
  { to: "/near?what=indoor", name: ["Gyms and sports centres", "जिम और खेल केंद्र"], words: "gym indoor sports जिम" },
  { to: "/leaderboard", name: ["Points", "अंक"], words: "points leaderboard rank अंक" },
  { to: "/account", name: ["Your account and updates", "आपका खाता"], words: "account sign in login updates खाता" },
  { to: "/about", name: ["How it works and how accurate it is", "जानकारी और सटीकता"], words: "about accuracy model data limits" },
];

type Props = { lang: Lang; open: boolean; onClose: () => void; onAsk: (question: string) => void };

export default function Search({ lang, open, onClose, onAsk }: Props) {
  const hi = lang === "hi", i = hi ? 1 : 0;
  const [words, setWords] = useState("");
  const [spots, setSpots] = useState<Hotspot[]>([]);
  const [towns, setTowns] = useState<Place[]>([]);
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    setWords("");
    input.current?.focus();
    api.hotspots().then(setSpots).catch(() => undefined);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const text = words.trim().toLowerCase();
  useEffect(() => {
    setTowns([]);
    if (!open || text.length < 3 || text.split(" ").length > 3) return;
    const stop = new AbortController();
    const id = setTimeout(() => searchPlaces(text, hi, stop.signal).then((p) => setTowns(p.slice(0, 3))).catch(() => undefined), 350);
    return () => { clearTimeout(id); stop.abort(); };
  }, [text, hi, open]);

  if (!open) return null;
  const parts = text.split(/\s+/).filter(Boolean);
  const pages = PAGES.filter((p) => parts.every((w) => `${p.name.join(" ")} ${p.words}`.toLowerCase().includes(w)));
  const reports = text.length > 1 ? spots.filter((s) => placeName(s, lang).toLowerCase().includes(text)).slice(0, 4) : [];
  const go = (to: string) => { onClose(); navigate(to); };
  const ask = () => { onClose(); onAsk(words.trim()); };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text) return;
    const asked = understand(words);
    if (asked.type === "page") go(asked.to);
    else if (asked.type === "outing") go(`/?say=${encodeURIComponent(words.trim())}`);
    else if (pages[0]) go(pages[0].to);
    else ask();
  };
  return (
    <div className="sheet-backdrop top" onClick={onClose}>
      <div className="sheet find" role="dialog" aria-modal="true" aria-label={hi ? "खोजें" : "Search"} onClick={(e) => e.stopPropagation()}>
        <form className="composer" onSubmit={submit}>
          <input ref={input} type="search" value={words} maxLength={140} onChange={(e) => setWords(e.target.value)} aria-label={hi ? "खोजें या पूछें" : "Search or ask"}
            placeholder={hi ? "खोजें या पूछें" : "Search or ask anything"} />
          <button type="button" className="close" onClick={onClose} aria-label={hi ? "बंद करें" : "Close"}><CloseIcon /></button>
        </form>
        <div className="hits">
          {text && <button onClick={ask}><strong>{hi ? `पूछें: ${words.trim()}` : `Ask: ${words.trim()}`}</strong><small>{hi ? "बायो मंत्र जवाब देगा" : "Bio Mantra answers"}</small></button>}
          {pages.map((p) => <button key={p.to} onClick={() => go(p.to)}><strong>{p.name[i]}</strong></button>)}
          {towns.map((p) => <button key={`${p.lat},${p.lon}`} onClick={() => { choosePlace(p); go("/air"); }}><strong>{hi ? `${p.name} की हवा` : `Air in ${p.name}`}</strong><small>{p.region}</small></button>)}
          {reports.map((s) => <button key={s.id} onClick={() => go(`/reports?id=${s.id}`)}><strong>{placeName(s, lang)}</strong><small>{stepText(s, lang)}</small></button>)}
        </div>
      </div>
    </div>
  );
}
