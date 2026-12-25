// App layout: header (with the main links on tablets and laptops), routes, footer, and the bottom bar on phones.
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { api, canSetServer, type Lang, type User } from "./api";
import { t } from "./i18n";
import { AirIcon, AskIcon, ModeIcon, PersonIcon, PointsIcon, ReportsIcon, TodayIcon } from "./icons";
import { useTheme } from "./theme";
import Home from "./pages/Home";
import Assistant from "./components/Assistant";
import ErrorBoundary from "./components/ErrorBoundary";

// Pages other than Today load on demand, so the first screen downloads less.
const Act = lazy(() => import("./pages/Act"));
const Leaderboard = lazy(() => import("./pages/Leaderboard"));
const Reports = lazy(() => import("./pages/Reports"));
const Admin = lazy(() => import("./pages/Admin"));
const About = lazy(() => import("./pages/About"));
const Account = lazy(() => import("./pages/Account"));
const AccountForm = lazy(() => import("./components/AccountForm"));
const Settings = lazy(() => import("./pages/Settings"));
const Environment = lazy(() => import("./pages/Environment"));

const native = Capacitor.isNativePlatform();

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

export default function App() {
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem("lang") === "hi" ? "hi" : "en"));
  const [user, setUserState] = useState<User | null | undefined>(savedAccount); // undefined = still asking
  const [asking, setAsking] = useState(false);
  const { flip } = useTheme();
  const path = useLocation().pathname;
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

  const links = (report: string) => (
    <>
      <NavLink to="/" end><TodayIcon />{t(lang, "home")}</NavLink>
      <NavLink to="/air"><AirIcon />{t(lang, "air")}</NavLink>
      <NavLink to="/act" className="report">{report}</NavLink>
      <NavLink to="/reports"><ReportsIcon />{t(lang, "reports")}</NavLink>
      <NavLink to="/leaderboard"><PointsIcon />{t(lang, "leaderboard")}</NavLink>
    </>
  );

  return (
    <>
      <a className="skip" href="#main">{hi ? "सीधे सामग्री पर जाएँ" : "Skip to content"}</a>
      <header className={path === "/reports" || path === "/map" ? "top ondeep" : "top"}>
        <div className="wrap">
          <Link to="/" className="name">Bio Mantra</Link>
          <nav className="topnav" aria-label={hi ? "मुख्य" : "Main"}>{links(t(lang, "reportProblem"))}</nav>
          <div className="tools">
            <button onClick={() => setAsking(true)} aria-label={t(lang, "ask")} title={t(lang, "ask")}><AskIcon /></button>
            <button onClick={() => setLang(hi ? "en" : "hi")} lang={hi ? "en" : "hi"} aria-label={hi ? "Switch to English" : "हिंदी में देखें"}>{hi ? "EN" : "हिं"}</button>
            <button onClick={flip} aria-label={hi ? "दिन या रात के रंग" : "Switch day and night"}><ModeIcon /></button>
            <Link to="/account" aria-label={user ? (hi ? `खाता: ${user.name}` : `Account: ${user.name}`) : t(lang, "account")} title={user?.name ?? t(lang, "account")}>
              {user ? <b className="me" aria-hidden="true">{[...user.name][0]}</b> : <PersonIcon />}
            </Link>
          </div>
        </div>
      </header>
      <main id="main">
        <ErrorBoundary resetKey={path}>
          <Suspense fallback={<div className="page" aria-busy="true"><div className="skel big" /><div className="skel" /><div className="skel short" /></div>}>
            <Routes>
              <Route path="/" element={<Home lang={lang} />} />
              <Route path="/act" element={user === undefined ? waiting : user ? <Act lang={lang} user={user} />
                : <div className="page narrow"><AccountForm lang={lang} title={hi ? "फ़ोटो भेजने के लिए खाता चाहिए" : "First, who is sending the photo?"} onDone={setUser} /></div>} />
              <Route path="/account" element={user === undefined ? waiting : <Account lang={lang} user={user} onUser={setUser} />} />
              <Route path="/leaderboard" element={<Leaderboard lang={lang} user={user ?? null} />} />
              <Route path="/reports" element={<Reports lang={lang} />} />
              <Route path="/map" element={<Reports lang={lang} startOnMap />} />
              <Route path="/air" element={<Environment lang={lang} />} />
              {/* Staff only: not linked anywhere, needs a sign-in, and not part of the phone app. */}
              {!native && <Route path="/admin" element={<Admin />} />}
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
          <Link to="/about">{t(lang, "about")}</Link>
          {canSetServer && <Link to="/settings">{t(lang, "settings")}</Link>}
        </div>
      </footer>
      <nav className="dock" aria-label={hi ? "मुख्य" : "Main"}>{links(t(lang, "act"))}</nav>
      <Assistant lang={lang} open={asking} onClose={() => setAsking(false)} />
    </>
  );
}
