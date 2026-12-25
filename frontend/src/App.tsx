// App layout: header (with the main links on tablets and laptops), routes, footer, and the bottom bar on phones.
import { lazy, Suspense, useEffect, useState } from "react";
import { Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import type { Lang, User } from "./api";
import { t } from "./i18n";
import { loadUser, saveUser } from "./user";
import { AirIcon, AskIcon, ModeIcon, PointsIcon, ReportsIcon, TodayIcon } from "./icons";
import { useTheme } from "./theme";
import Home from "./pages/Home";
import UserPicker from "./pages/UserPicker";
import Assistant from "./components/Assistant";
import ErrorBoundary from "./components/ErrorBoundary";

// Pages other than Today load on demand, so the first screen downloads less.
const Act = lazy(() => import("./pages/Act"));
const Leaderboard = lazy(() => import("./pages/Leaderboard"));
const Reports = lazy(() => import("./pages/Reports"));
const Admin = lazy(() => import("./pages/Admin"));
const About = lazy(() => import("./pages/About"));
const Settings = lazy(() => import("./pages/Settings"));
const Environment = lazy(() => import("./pages/Environment"));

const native = Capacitor.isNativePlatform();
// The server address is only for the phone app and for running the project on a laptop, never for visitors.
const showSettings = native || import.meta.env.DEV;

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
  const [user, setUserState] = useState<User | null>(loadUser);
  const [asking, setAsking] = useState(false);
  const { flip } = useTheme();
  const path = useLocation().pathname;
  const hi = lang === "hi";

  useEffect(() => { document.documentElement.lang = lang; }, [lang]);
  useEffect(() => { window.scrollTo(0, 0); }, [path]);

  const setLang = (next: Lang) => { localStorage.setItem("lang", next); setLangState(next); };
  const setUser = (next: User | null) => { saveUser(next); setUserState(next); };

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
          </div>
        </div>
      </header>
      <main id="main">
        <ErrorBoundary resetKey={path}>
          <Suspense fallback={<div className="page" aria-busy="true"><div className="skel big" /><div className="skel" /><div className="skel short" /></div>}>
            <Routes>
              <Route path="/" element={<Home lang={lang} />} />
              <Route path="/act" element={user ? <Act lang={lang} user={user} onSwitchUser={() => setUser(null)} /> : <UserPicker lang={lang} onPick={setUser} />} />
              <Route path="/leaderboard" element={<Leaderboard lang={lang} user={user} />} />
              <Route path="/reports" element={<Reports lang={lang} />} />
              <Route path="/map" element={<Reports lang={lang} startOnMap />} />
              <Route path="/air" element={<Environment lang={lang} />} />
              {/* Staff only: not linked anywhere, needs a sign-in, and not part of the phone app. */}
              {!native && <Route path="/admin" element={<Admin />} />}
              <Route path="/about" element={<About />} />
              {showSettings && <Route path="/settings" element={<Settings lang={lang} />} />}
              <Route path="*" element={<NotFound lang={lang} />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>
      </main>
      <footer className="foot">
        <div className="wrap">
          <p>{t(lang, "awareness")}</p>
          <Link to="/about">{t(lang, "about")}</Link>
          {showSettings && <Link to="/settings">{t(lang, "settings")}</Link>}
        </div>
      </footer>
      <nav className="dock" aria-label={hi ? "मुख्य" : "Main"}>{links(t(lang, "act"))}</nav>
      <Assistant lang={lang} open={asking} onClose={() => setAsking(false)} />
    </>
  );
}
