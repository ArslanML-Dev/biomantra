// App layout: header (with the main links on tablets and laptops), routes, footer, and the bottom bar on phones.
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { api, canSetServer, type Lang, type User } from "./api";
import { t } from "./i18n";
import { BackIcon, BookIcon, LungsIcon, ModeIcon, PersonIcon, RouteIcon, SearchIcon, TodayIcon, TreeIcon } from "./icons";
import { useTheme } from "./theme";
import Home from "./pages/Home";
import { opensEasy } from "./easy/kept";
import Help from "./pages/Help"; // in the first download, so it opens without internet
import Assistant from "./components/Assistant";
import Search from "./components/Search";
import Tour from "./components/Tour";
import Tabs from "./components/Tabs";
import ErrorBoundary from "./components/ErrorBoundary";
import { MarksProvider, useMarks } from "./marks";
import { NowProvider, useNow } from "./now";
import Languages from "./components/Languages";
import Sky from "./components/Sky";
import Mark from "./components/Mark";
import { useScrollMemory } from "./scroll";
import { count } from "./track";
import { describePage } from "./title";
import { setTongue, showIn, useTongue } from "./tongue";

// Pages other than Today load on demand, so the first screen downloads less.
const Easy = lazy(() => import("./pages/Easy")); // the picture view, for people who don't read
const Plan = lazy(() => import("./pages/Plan"));
const Learn = lazy(() => import("./pages/Learn"));
const Week = lazy(() => import("./pages/Week"));
const Roof = lazy(() => import("./pages/Roof"));
const Near = lazy(() => import("./pages/Near"));
const Act = lazy(() => import("./pages/Act"));
const Community = lazy(() => import("./pages/Community"));
const Reports = lazy(() => import("./pages/Reports"));
const Admin = lazy(() => import("./pages/Admin"));
const About = lazy(() => import("./pages/About"));
const Account = lazy(() => import("./pages/Account"));
const Settings = lazy(() => import("./pages/Settings"));
const Environment = lazy(() => import("./pages/Environment"));

// The pages behind each main link, shown as tabs under the header.
const GROUPS: { paths: string[]; tabs: { to: string; name: [string, string] }[] }[] = [
  { paths: ["/plan", "/week"], tabs: [{ to: "/plan", name: ["Plan my day", "दिन की योजना"] }, { to: "/week", name: ["Week ahead", "आगे के 7 दिन"] }] },
  { paths: ["/community", "/act", "/reports", "/map"], tabs: [{ to: "/community", name: ["Our tree", "हमारा पेड़"] }, { to: "/act", name: ["Send a photo", "फ़ोटो भेजें"] }, { to: "/reports", name: ["All reports", "सभी रिपोर्टें"] }] },
  { paths: ["/learn", "/air"], tabs: [{ to: "/learn", name: ["In plain words", "आसान शब्दों में"] }, { to: "/air", name: ["Air right now", "हवा अभी"] }, { to: "/air?view=map", name: ["Across India", "पूरा भारत"] }] },
  { paths: ["/help", "/near"], tabs: [{ to: "/help", name: ["What to do", "क्या करें"] }, { to: "/near", name: ["Hospitals and chemists", "अस्पताल और दवा"] }] },
];
const OVER_PHOTO = ["/", "/air", "/reports", "/map"]; // pages that open with a picture under the header

const ACCOUNT_KEY = "account"; // the last signed-in profile, so the page does not wait for a sleeping server

/** The profile saved on this device, or undefined when only the server can say. */
function savedAccount(): User | undefined {
  try { return (JSON.parse(localStorage.getItem(ACCOUNT_KEY) ?? "null") as User | null) ?? undefined; } catch { return undefined; }
}

/** Shown for an unknown address instead of a blank page. */
function NotFound({ lang }: { lang: Lang }) {
  return (
    <><Sky title={t(lang, "notFound")} /><div className="page"><Link to="/" className="btn">{t(lang, "goHome")}</Link></div></>
  );
}

/** A dot with the number of unread updates. */
function Unread({ hi }: { hi: boolean }) {
  const { unread } = useMarks();
  return unread ? <i className="dot" role="img" aria-label={hi ? `${unread} नई ख़बरें` : `${unread} new updates`}>{unread > 9 ? "9+" : unread}</i> : null;
}

/** Shown with the ten languages nobody wrote by hand. */
const MACHINE = "Translated by AI and not yet checked by a speaker of this language.";

/** The sun of this hour, next to the name. */
function Logo() {
  return <Mark pm={useNow().pm ?? 40} />;
}

/** Shown while a page is on its way. */
const Waiting = () => <><Sky /><div className="page" aria-busy="true"><div className="skel big" /><div className="skel" /><div className="skel short" /></div></>;

export default function App() {
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem("lang") === "hi" ? "hi" : "en"));
  const [user, setUserState] = useState<User | null | undefined>(savedAccount); // undefined = still asking
  const [asking, setAsking] = useState<string | null>(null); // the first question, or "" for an empty panel
  const [searching, setSearching] = useState(false);
  const [touring, setTouring] = useState(false);
  const { flip } = useTheme();
  const { pathname: path, search } = useLocation();
  const hi = lang === "hi";

  const tongue = useTongue();
  const [words, setWords] = useState<"ready" | "working" | "failed">("ready"); // the page in an extra language
  useEffect(() => { document.documentElement.lang = tongue ?? lang; }, [lang, tongue]);
  useEffect(() => { setWords("ready"); return tongue ? showIn(tongue, () => api.words(tongue), setWords) : undefined; }, [tongue]);
  const navigate = useNavigate();
  useScrollMemory();
  useEffect(() => count("$pageview"), [path]);
  useEffect(() => describePage(path, lang), [path, lang]);

  const setLang = (next: Lang) => { setTongue(null); localStorage.setItem("lang", next); setLangState(next); };
  const setUser = (next: User | null) => {
    if (next) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(next)); else localStorage.removeItem(ACCOUNT_KEY);
    setUserState(next);
  };
  useEffect(() => {
    localStorage.removeItem("user"); // the demo name chosen before there were accounts
    api.me().then((r) => setUser(r.user)).catch(() => setUserState((u) => u ?? null));
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const quick = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k";
      const slash = e.key === "/" && !e.ctrlKey && !e.metaKey && !/^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName);
      if (!quick && !slash) return;
      e.preventDefault();
      setSearching((on) => (quick ? !on : true));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const easy = path === "/easy"; // has its own header and bar
  const group = GROUPS.find((g) => g.paths.includes(path));
  const isOn = (to: string) => (to.includes("?") ? path + search === to : path === to && !(path === "/air" && search.includes("view=map"))) || (to === "/reports" && path === "/map");
  /** A main link stays marked on every page of its group. */
  const main = (to: string, extra = "") => `${group?.tabs[0].to === to || path === to ? "active" : ""} ${extra}`.trim();
  const links = (report: string) => (
    <>
      <Link to="/" className={main("/")}><TodayIcon />{t(lang, "home")}</Link>
      <Link to="/learn" className={main("/learn")}><BookIcon />{hi ? "समझें" : "Understand"}</Link>
      <Link to="/act" className={main("/act", "report")}>{report}</Link>
      <Link to="/community" className={main("/community")}><TreeIcon />{t(lang, "leaderboard")}</Link>
      <Link to="/plan" className={main("/plan", "wideonly")}><RouteIcon />{hi ? "बाहर जाएँ" : "Go out"}</Link>
      <Link to="/help" className={main("/help", "help")}><LungsIcon />{hi ? "मदद" : "Help"}</Link>
    </>
  );

  return (
    <MarksProvider user={user} lang={lang}>
      <a className="skip" href="#main">{hi ? "सीधे सामग्री पर जाएँ" : "Skip to content"}</a>
      <NowProvider lang={lang} className={group ? "app grouped" : "app"}>
      {!easy && <header className={OVER_PHOTO.includes(path) && !(path === "/air" && search.includes("view=map")) ? "top ondeep" : "top"}>
        <div className="wrap">
          {path !== "/" && <button className="goback" onClick={() => ((history.state as { idx?: number } | null)?.idx ? navigate(-1) : navigate("/"))} aria-label={hi ? "वापस" : "Back"} title={hi ? "वापस" : "Back"}><BackIcon /><span>{hi ? "वापस" : "Back"}</span></button>}
          <Link to="/" className="name"><Logo />Bio Mantra</Link>
          <nav className="topnav" aria-label={hi ? "मुख्य" : "Main"}>{links(t(lang, "reportProblem"))}</nav>
          <div className="tools">
            <button onClick={() => setSearching(true)} aria-label={hi ? "खोजें या पूछें" : "Search or ask"} title={hi ? "खोजें या पूछें (Ctrl K)" : "Search or ask (Ctrl K)"}><SearchIcon /></button>
            <Languages lang={lang} onLang={setLang} />
            <button onClick={flip} aria-label={hi ? "दिन या रात के रंग" : "Switch day and night"} title={hi ? "दिन या रात के रंग" : "Switch day and night"}><ModeIcon /></button>
            <Link to="/account" aria-label={user ? (hi ? `खाता: ${user.name}` : `Account: ${user.name}`) : t(lang, "account")} title={user?.name ?? t(lang, "account")}>
              {user ? <b className="me" aria-hidden="true">{[...user.name][0]}</b> : <PersonIcon />}
              <Unread hi={hi} />
            </Link>
          </div>
        </div>
        {group && (
          <Tabs nav className="subnav wrap" label={hi ? "इस हिस्से में" : "In this part"}>
            {group.tabs.map((x) => <Link key={x.to} to={x.to} aria-current={isOn(x.to) ? "page" : undefined}>{x.name[hi ? 1 : 0]}</Link>)}
          </Tabs>
        )}
      </header>}
      <main id="main" key={path}>
        {tongue && (words !== "ready" || path === "/help") && (
          <div className="machine"><p className="wrap" role="status">{words === "working" ? "This language is being prepared for the first time. The page changes as the words arrive."
            : words === "failed" ? "This language can't be loaded right now, so the page is in English." : <>{MACHINE} If a step here is unclear, call 112 and ask.</>}</p></div>
        )}
        <ErrorBoundary resetKey={path}>
          <Suspense fallback={<Waiting />}>
            <Routes>
              <Route path="/" element={opensEasy() ? <Navigate to="/easy" replace /> : <Home lang={lang} onAsk={setAsking} />} />
              <Route path="/easy" element={user === undefined ? <Waiting /> : <Easy lang={lang} user={user} onUser={setUser} onLang={setLang} />} />
              <Route path="/plan" element={<Plan lang={lang} />} />
              <Route path="/go" element={<Navigate to="/plan" replace />} />
              <Route path="/learn" element={<Learn lang={lang} />} />
              <Route path="/week" element={<Week lang={lang} />} />
              <Route path="/roof" element={<Roof lang={lang} />} />
              <Route path="/near" element={<Near lang={lang} />} />
              <Route path="/help" element={<Help lang={lang} />} />
              <Route path="/act" element={user === undefined ? <Waiting /> : <Act lang={lang} user={user} onUser={setUser} />} />
              <Route path="/account" element={user === undefined ? <Waiting /> : <Account lang={lang} user={user} onUser={setUser} />} />
              <Route path="/community" element={<Community lang={lang} user={user ?? null} />} />
              <Route path="/leaderboard" element={<Navigate to="/community" replace />} />
              <Route path="/reports" element={<Reports lang={lang} />} />
              <Route path="/map" element={<Reports lang={lang} startOnMap />} />
              <Route path="/air" element={<Environment lang={lang} />} />
              {/* Staff only: linked from the account page of staff, and the server checks the role on every request. */}
              <Route path="/admin" element={<Admin />} />
              <Route path="/about" element={<About />} />
              {canSetServer && <Route path="/settings" element={<Settings lang={lang} />} />}
              <Route path="*" element={<NotFound lang={lang} />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>
      {!easy && <footer className="foot">
        <div className="wrap">
          <p className="aim"><Logo />{hi ? "अपनी जगह को लेवल अप करो" : "Level up where you live"}</p>
          <nav aria-label={hi ? "और पेज" : "More pages"}>
            <button onClick={() => setAsking("")}>{t(lang, "ask")}</button>
            <Link to="/easy">{hi ? "चित्र और आवाज़" : "Pictures and voice"}</Link>
            <Link to="/learn">{hi ? "विशेषज्ञ, आसान शब्दों में" : "Experts, in plain words"}</Link>
            <Link to="/plan">{hi ? "दिन की योजना" : "Plan my day"}</Link>
            <Link to="/near">{hi ? "अस्पताल और दवा" : "Hospitals and chemists"}</Link>
            <Link to="/roof">{hi ? "आपकी छत" : "Your roof"}</Link>
            <Link to="/community">{t(lang, "leaderboard")}</Link>
            <Link to="/about">{t(lang, "about")}</Link>
            <button onClick={() => { navigate("/"); setTouring(true); }}>{hi ? "छोटा परिचय" : "Short tour"}</button>
            {canSetServer && <Link to="/settings">{t(lang, "settings")}</Link>}
          </nav>
          <p>{t(lang, "awareness")}</p>
          {tongue && <p>{MACHINE}</p>}
        </div>
      </footer>}
      {!easy && <nav className="dock" aria-label={hi ? "मुख्य" : "Main"}>{links(t(lang, "act"))}</nav>}
      <Search lang={lang} open={searching} onClose={() => setSearching(false)} onAsk={setAsking}
        commands={[
          { name: ["हिंदी में देखें", "Switch to English"], words: "language hindi english bhasha भाषा", run: () => setLang(hi ? "en" : "hi") },
          { name: ["Switch day and night", "दिन या रात के रंग"], words: "dark light theme mode रात", run: flip },
          { name: ["Pictures and voice", "चित्र और आवाज़"], words: "easy simple listen voice picture read suno आसान सुनो चित्र", run: () => navigate("/easy") },
          { name: ["Take the short tour", "छोटा परिचय देखें"], words: "tour guide start परिचय", run: () => { navigate("/"); setTouring(true); } },
        ]} />
      <Tour lang={lang} run={touring && path === "/"} onRun={setTouring} />
      <Assistant lang={lang} open={asking !== null} first={asking ?? ""} onClose={() => setAsking(null)} />
      </NowProvider>
    </MarksProvider>
  );
}
