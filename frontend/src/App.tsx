// App layout: header (with the main links on tablets and laptops), routes, footer, and the bottom bar on phones.
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, Route, Routes, useLocation } from "react-router-dom";
import { api, canSetServer, type Lang, type User } from "./api";
import { t } from "./i18n";
import { AirIcon, LungsIcon, ModeIcon, PersonIcon, RouteIcon, SearchIcon, TodayIcon } from "./icons";
import { useTheme } from "./theme";
import Home from "./pages/Home";
import Help from "./pages/Help"; // in the first download, so it opens without internet
import Assistant from "./components/Assistant";
import Search from "./components/Search";
import Tabs from "./components/Tabs";
import ErrorBoundary from "./components/ErrorBoundary";
import { MarksProvider, useMarks } from "./marks";

// Pages other than Today load on demand, so the first screen downloads less.
const Plan = lazy(() => import("./pages/Plan"));
const Go = lazy(() => import("./pages/Go"));
const Near = lazy(() => import("./pages/Near"));
const Act = lazy(() => import("./pages/Act"));
const Leaderboard = lazy(() => import("./pages/Leaderboard"));
const Reports = lazy(() => import("./pages/Reports"));
const Admin = lazy(() => import("./pages/Admin"));
const About = lazy(() => import("./pages/About"));
const Account = lazy(() => import("./pages/Account"));
const Settings = lazy(() => import("./pages/Settings"));
const Environment = lazy(() => import("./pages/Environment"));

// The pages behind each main link, shown as tabs under the header.
const GROUPS: { paths: string[]; tabs: { to: string; name: [string, string] }[] }[] = [
  { paths: ["/plan", "/go"], tabs: [{ to: "/plan", name: ["Plan my day", "दिन की योजना"] }, { to: "/go", name: ["Cleaner way", "साफ़ रास्ता"] }] },
  { paths: ["/act", "/reports", "/map", "/leaderboard"], tabs: [{ to: "/act", name: ["Send a photo", "फ़ोटो भेजें"] }, { to: "/reports", name: ["All reports", "सभी रिपोर्टें"] }, { to: "/leaderboard", name: ["Points", "अंक"] }] },
  { paths: ["/air"], tabs: [{ to: "/air", name: ["Right now", "अभी"] }, { to: "/air?view=map", name: ["Across India", "पूरा भारत"] }] },
  { paths: ["/help", "/near"], tabs: [{ to: "/help", name: ["What to do", "क्या करें"] }, { to: "/near", name: ["Near me", "मेरे पास"] }] },
];
const OVER_PHOTO = ["/", "/go", "/air", "/reports", "/map"]; // pages that open with a picture under the header

const ACCOUNT_KEY = "account"; // the last signed-in profile, so the page does not wait for a sleeping server

/** The profile saved on this device, or undefined when only the server can say. */
function savedAccount(): User | undefined {
  try { return (JSON.parse(localStorage.getItem(ACCOUNT_KEY) ?? "null") as User | null) ?? undefined; } catch { return undefined; }
}

/** Shown for an unknown address instead of a blank page. */
function NotFound({ lang }: { lang: Lang }) {
  return (
    <div className="page">
      <h1>{t(lang, "notFound")}</h1>
      <Link to="/" className="btn">{t(lang, "goHome")}</Link>
    </div>
  );
}

/** A dot with the number of unread updates. */
function Unread({ hi }: { hi: boolean }) {
  const { unread } = useMarks();
  return unread ? <i className="dot" role="img" aria-label={hi ? `${unread} नई ख़बरें` : `${unread} new updates`}>{unread > 9 ? "9+" : unread}</i> : null;
}

export default function App() {
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem("lang") === "hi" ? "hi" : "en"));
  const [user, setUserState] = useState<User | null | undefined>(savedAccount); // undefined = still asking
  const [asking, setAsking] = useState<string | null>(null); // the first question, or "" for an empty panel
  const [searching, setSearching] = useState(false);
  const { flip } = useTheme();
  const { pathname: path, search } = useLocation();
  const hi = lang === "hi";

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => { window.scrollTo(0, 0); }, [path]);

  const setLang = (next: Lang) => { localStorage.setItem("lang", next); setLangState(next); };
  const setUser = (next: User | null) => {
    if (next) localStorage.setItem(ACCOUNT_KEY, JSON.stringify(next)); else localStorage.removeItem(ACCOUNT_KEY);
    setUserState(next);
  };
  useEffect(() => {
    localStorage.removeItem("user"); // the demo name chosen before there were accounts
    api.me().then((r) => setUser(r.user)).catch(() => setUserState((u) => u ?? null));
  }, []);
  const waiting = <div className="page" aria-busy="true"><div className="skel big" /><div className="skel" /></div>;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || /^(INPUT|TEXTAREA|SELECT)$/.test((e.target as HTMLElement).tagName)) return;
      e.preventDefault();
      setSearching(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const group = GROUPS.find((g) => g.paths.includes(path));
  const isOn = (to: string) => (to.includes("?") ? path + search === to : path === to && !(path === "/air" && search.includes("view=map"))) || (to === "/reports" && path === "/map");
  /** A main link stays marked on every page of its group. */
  const main = (to: string, extra = "") => `${group?.tabs[0].to === to || path === to ? "active" : ""} ${extra}`.trim();
  const links = (report: string) => (
    <>
      <Link to="/" className={main("/")}><TodayIcon />{t(lang, "home")}</Link>
      <Link to="/plan" className={main("/plan")}><RouteIcon />{hi ? "बाहर जाएँ" : "Go out"}</Link>
      <Link to="/act" className={main("/act", "report")}>{report}</Link>
      <Link to="/air" className={main("/air")}><AirIcon />{t(lang, "air")}</Link>
      <Link to="/help" className={main("/help", "help")}><LungsIcon />{hi ? "मदद" : "Help"}</Link>
    </>
  );

  return (
    <MarksProvider user={user} lang={lang}>
      <a className="skip" href="#main">{hi ? "सीधे सामग्री पर जाएँ" : "Skip to content"}</a>
      <div className={group ? "app grouped" : "app"}>
      <header className={OVER_PHOTO.includes(path) && !search.includes("view=map") ? "top ondeep" : "top"}>
        <div className="wrap">
          <Link to="/" className="name"><i aria-hidden="true" />Bio Mantra</Link>
          <nav className="topnav" aria-label={hi ? "मुख्य" : "Main"}>{links(t(lang, "reportProblem"))}</nav>
          <div className="tools">
            <button onClick={() => setSearching(true)} aria-label={hi ? "खोजें या पूछें" : "Search or ask"} title={hi ? "खोजें या पूछें ( / )" : "Search or ask ( / )"}><SearchIcon /></button>
            <button onClick={() => setLang(hi ? "en" : "hi")} lang={hi ? "en" : "hi"} aria-label={hi ? "Switch to English" : "हिंदी में देखें"}>{hi ? "EN" : "हिं"}</button>
            <button onClick={flip} aria-label={hi ? "दिन या रात के रंग" : "Switch day and night"}><ModeIcon /></button>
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
      </header>
      <main id="main" key={path}>
        <ErrorBoundary resetKey={path}>
          <Suspense fallback={<div className="page" aria-busy="true"><div className="skel big" /><div className="skel" /><div className="skel short" /></div>}>
            <Routes>
              <Route path="/" element={<Home lang={lang} onAsk={setAsking} />} />
              <Route path="/plan" element={<Plan lang={lang} />} />
              <Route path="/go" element={<Go lang={lang} />} />
              <Route path="/near" element={<Near lang={lang} />} />
              <Route path="/help" element={<Help lang={lang} />} />
              <Route path="/act" element={user === undefined ? waiting : <Act lang={lang} user={user} onUser={setUser} />} />
              <Route path="/account" element={user === undefined ? waiting : <Account lang={lang} user={user} onUser={setUser} />} />
              <Route path="/leaderboard" element={<Leaderboard lang={lang} user={user ?? null} />} />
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
      <footer className="foot">
        <div className="wrap">
          <p>{t(lang, "awareness")}</p>
          <button onClick={() => setAsking("")}>{t(lang, "ask")}</button>
          <Link to="/leaderboard">{t(lang, "leaderboard")}</Link>
          <Link to="/about">{t(lang, "about")}</Link>
          {canSetServer && <Link to="/settings">{t(lang, "settings")}</Link>}
        </div>
      </footer>
      <nav className="dock" aria-label={hi ? "मुख्य" : "Main"}>{links(t(lang, "act"))}</nav>
      <Search lang={lang} open={searching} onClose={() => setSearching(false)} onAsk={setAsking} />
      <Assistant lang={lang} open={asking !== null} first={asking ?? ""} onClose={() => setAsking(null)} />
      </div>
    </MarksProvider>
  );
}
