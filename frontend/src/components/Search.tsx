// Search everything from any page (press Ctrl K or /): pages, reports, a town's air, or a question for Ask Bio Mantra.
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent as KeyPress } from "react";
import { useNavigate } from "react-router-dom";
import { api, type Hotspot, type Lang } from "../api";
import { understand } from "../ask";
import { CloseIcon } from "../icons";
import { choosePlace, searchPlaces, type Place } from "../places";
import { placeName, stepText } from "./ReportSteps";

const PAGES: { to: string; name: [string, string]; words: string }[] = [
  { to: "/", name: ["Today's air", "आज की हवा"], words: "home today now hour best time" },
  { to: "/plan", name: ["Plan my day", "दिन की योजना"], words: "plan heat hot schedule calendar dose mask run walk cricket योजना" },
  { to: "/go", name: ["Find the cleaner way", "साफ़ रास्ता"], words: "route way directions travel cab cycle commute leave रास्ता" },
  { to: "/week", name: ["Week ahead: storms, heavy rain, heat", "आगे के 7 दिन: तूफ़ान, भारी बारिश, गर्मी"], words: "week weather forecast warning thunderstorm lightning flood cold wind barish aandhi mausam मौसम बारिश" },
  { to: "/roof", name: ["What your roof can give: rainwater and solar", "आपकी छत: बारिश का पानी और सौर बिजली"], words: "roof rain water harvesting solar panel electricity bill subsidy surya ghar chhat छत सोलर" },
  { to: "/air", name: ["Air right now: gases, UV and heat", "हवा अभी: गैसें, UV और गर्मी"], words: "aqi pm10 no2 ozone uv heat temperature compare" },
  { to: "/air?view=map", name: ["Air across India", "पूरे भारत की हवा"], words: "map india city cities cleanest worst नक्शा" },
  { to: "/act", name: ["Report smoke, waste, water, drains or trees", "धुआँ, कचरा, पानी, नाली या पेड़ की रिपोर्ट"], words: "drain waterlogging mosquito tree cutting felling naali ped पेड़ नाली report water sewage leak tap pani garbage waste dump burning kachra photo cleanup sapling points कचरा" },
  { to: "/reports", name: ["All reports", "सभी रिपोर्टें"], words: "reports map status clean followed रिपोर्ट" },
  { to: "/help", name: ["Help: breathing, heat stroke, storm, flood, water, fire", "मदद: साँस, लू, तूफ़ान, बाढ़, पानी, आग"], words: "lightning baadh बाढ़ help heat stroke loo lu boil water ors smoke emergency 112 108 asthma inhaler ambulance fire sos मदद" },
  { to: "/near?what=hospital", name: ["Hospitals near me", "पास के अस्पताल"], words: "hospital doctor clinic aspatal near अस्पताल" },
  { to: "/near?what=chemist", name: ["Chemists near me", "पास की दवा दुकान"], words: "chemist pharmacy medicine dawa mask n95 दवा" },
  { to: "/near?what=park", name: ["Parks near me", "पास के पार्क"], words: "park garden पार्क" },
  { to: "/near?what=indoor", name: ["Gyms and sports centres", "जिम और खेल केंद्र"], words: "gym indoor sports जिम" },
  { to: "/community", name: ["Community", "समुदाय"], words: "community tree leaves पेड़ points leaderboard rank अंक" },
  { to: "/account", name: ["Your account and updates", "आपका खाता"], words: "account sign in login updates खाता" },
  { to: "/about", name: ["How it works and how accurate it is", "जानकारी और सटीकता"], words: "about accuracy model data limits" },
];

export type Command = { name: [string, string]; words: string; run: () => void };
type Kind = "page" | "town" | "report" | "do";
const KINDS: { key: Kind; name: [string, string] }[] = [
  { key: "page", name: ["Pages", "पेज"] }, { key: "town", name: ["Towns", "शहर"] }, { key: "report", name: ["Reports", "रिपोर्टें"] }, { key: "do", name: ["Actions", "काम"] },
];
type Props = { commands: Command[]; lang: Lang; open: boolean; onClose: () => void; onAsk: (question: string) => void };

export default function Search({ lang, open, onClose, onAsk, commands }: Props) {
  const hi = lang === "hi", i = hi ? 1 : 0;
  const [words, setWords] = useState("");
  const [spots, setSpots] = useState<Hotspot[]>([]);
  const [towns, setTowns] = useState<Place[]>([]);
  const [kind, setKind] = useState<Kind | null>(null); // null = everything
  const [at, setAt] = useState(-1); // the line chosen with the arrow keys
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    const from = document.activeElement as HTMLElement | null; // the focus goes back here afterwards
    setWords("");
    setKind(null);
    input.current?.focus();
    api.hotspots().then(setSpots).catch(() => undefined);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); from?.focus?.({ preventScroll: true }); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const text = words.trim().toLowerCase();
  useEffect(() => setAt(-1), [text, kind]);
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
  const reports = (text.length > 1 || kind === "report") ? spots.filter((s) => placeName(s, lang).toLowerCase().includes(text)).slice(0, kind === "report" ? 20 : 4) : [];
  const go = (to: string) => { onClose(); navigate(to); };
  const ask = () => { onClose(); onAsk(words.trim()); };
  type Hit = { key: string; name: string; more?: string; run: () => void };
  const lists: Record<Kind, Hit[]> = {
    page: pages.map((p) => ({ key: p.to, name: p.name[i], run: () => go(p.to) })),
    town: towns.map((p) => ({ key: `${p.lat},${p.lon}`, name: hi ? `${p.name} की हवा` : `Air in ${p.name}`, more: p.region, run: () => { choosePlace(p); go("/air"); } })),
    report: reports.map((s) => ({ key: `r${s.id}`, name: placeName(s, lang), more: stepText(s, lang), run: () => go(`/reports?id=${s.id}`) })),
    do: commands.filter((c) => parts.every((w) => `${c.name.join(" ")} ${c.words}`.toLowerCase().includes(w))).map((c) => ({ key: c.name[0], name: c.name[i], run: () => { onClose(); c.run(); } })),
  };
  const hits: Hit[] = [
    ...(text && !kind ? [{ key: "ask", name: hi ? `पूछें: ${words.trim()}` : `Ask: ${words.trim()}`, more: hi ? "बायो मंत्र जवाब देगा" : "Bio Mantra answers", run: ask }] : []),
    ...(kind ? lists[kind] : [...lists.page, ...lists.town, ...lists.report, ...lists.do]),
  ];
  /** Up and down go through the list; the line stays in view. */
  const onArrow = (e: KeyPress<HTMLInputElement>) => {
    if ((e.key !== "ArrowDown" && e.key !== "ArrowUp") || !hits.length) return;
    e.preventDefault();
    const next = e.key === "ArrowDown" ? (at + 1) % hits.length : (at <= 0 ? hits.length : at) - 1;
    setAt(next);
    document.getElementById(`hit-${next}`)?.scrollIntoView({ block: "nearest" });
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (hits[at]) return hits[at].run();
    if (kind) return hits[0]?.run();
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
            role="combobox" aria-expanded={hits.length > 0} aria-controls="hits" aria-activedescendant={hits[at] ? `hit-${at}` : undefined} autoComplete="off" onKeyDown={onArrow}
            placeholder={hi ? "खोजें या पूछें" : "Search or ask anything"} />
          <button type="button" className="close" onClick={onClose} aria-label={hi ? "बंद करें" : "Close"}><CloseIcon /></button>
        </form>
        <div className="chips" role="group" aria-label={hi ? "क्या दिखाएँ" : "Show"}>
          {KINDS.map((k) => <button key={k.key} aria-pressed={kind === k.key} onClick={() => { setKind(kind === k.key ? null : k.key); input.current?.focus(); }}>{k.name[i]}</button>)}
        </div>
        <div className="hits" id="hits" role="listbox" aria-label={hi ? "नतीजे" : "Results"}>
          {hits.map((h, n) => <button key={h.key} id={`hit-${n}`} role="option" aria-selected={n === at} tabIndex={-1} onClick={h.run}><strong>{h.name}</strong>{h.more && <small>{h.more}</small>}</button>)}
          {!hits.length && <p className="note">{kind === "town" && text.length < 3 ? (hi ? "शहर का नाम लिखें।" : "Type the name of a town.") : hi ? "कुछ नहीं मिला।" : "Nothing found."}</p>}
        </div>
      </div>
    </div>
  );
}
