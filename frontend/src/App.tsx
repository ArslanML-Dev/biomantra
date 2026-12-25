// App layout: top bar, user picker gate, routes and the floating bottom nav (Home · Act · Leaderboard · Map).
import { lazy, Suspense, useState } from "react";
import { Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import type { Lang, User } from "./api";
import { t } from "./i18n";
import { loadUser, saveUser } from "./user";
import { CameraIcon, GearIcon, HomeIcon, LeafIcon, MapIcon, TrophyIcon, WindIcon } from "./icons";
import Home from "./pages/Home";
import UserPicker from "./pages/UserPicker";
import Assistant from "./components/Assistant";
import ErrorBoundary from "./components/ErrorBoundary";

// Pages other than Home load on demand, so the first screen downloads less (the map library alone is ~150 kB).
const Act = lazy(() => import("./pages/Act"));
const Leaderboard = lazy(() => import("./pages/Leaderboard"));
const MapPage = lazy(() => import("./pages/MapPage"));
const Admin = lazy(() => import("./pages/Admin"));
const About = lazy(() => import("./pages/About"));
const Settings = lazy(() => import("./pages/Settings"));
const Environment = lazy(() => import("./pages/Environment"));

/** Shown for an unknown address instead of a blank page. */
function NotFound({ lang }: { lang: Lang }) {
  return (
    <div className="card fadein">
      <div className="eyebrow">404</div>
      <h2>{t(lang, "notFound")}</h2>
      <Link to="/" className="btn gold">{t(lang, "goHome")}</Link>
    </div>
  );
}

/** Read the saved language (defaults to English). */
function savedLang(): Lang {
  return localStorage.getItem("lang") === "hi" ? "hi" : "en";
}

export default function App() {
  const [lang, setLangState] = useState<Lang>(savedLang);
  const [user, setUserState] = useState<User | null>(loadUser);
  const path = useLocation().pathname;
  const wide = ["/map", "/admin"].includes(path);
  const needsUser = !user && ["/", "/act"].includes(path);

  const setLang = (next: Lang) => {
    localStorage.setItem("lang", next);
    setLangState(next);
  };
  const setUser = (next: User | null) => {
    saveUser(next);
    setUserState(next);
  };

  return (
    <div className={wide ? "shell wide" : "shell"}>
      <header className="topbar">
        <Link to="/" className="brand" aria-label="Bio Mantra home">
          <span className="mono"><LeafIcon /></span>
          <span className="word">Bio <em>Mantra</em></span>
        </Link>
        <nav className="toplinks">
          <NavLink to="/about">{t(lang, "about")}</NavLink>
          <NavLink to="/settings" className="gear" aria-label={t(lang, "settings")} title={t(lang, "settings")}><GearIcon /></NavLink>
        </nav>
      </header>
      <main>
        <ErrorBoundary resetKey={path}>
          {needsUser ? <UserPicker lang={lang} onPick={setUser} /> : (
            <Suspense fallback={<div className="card"><div className="skel h" /><div className="skel" /><div className="skel short" /></div>}>
              <Routes>
                <Route path="/" element={<Home lang={lang} setLang={setLang} user={user} onSwitchUser={() => setUser(null)} />} />
                <Route path="/act" element={<Act lang={lang} user={user!} />} />
                <Route path="/leaderboard" element={<Leaderboard lang={lang} user={user} />} />
                <Route path="/map" element={<MapPage lang={lang} />} />
                <Route path="/air" element={<Environment lang={lang} />} />
                {/* Staff only: not linked anywhere, needs a sign-in, and not part of the phone app. */}
                {!Capacitor.isNativePlatform() && <Route path="/admin" element={<Admin />} />}
                <Route path="/about" element={<About />} />
                <Route path="/settings" element={<Settings lang={lang} />} />
                <Route path="*" element={<NotFound lang={lang} />} />
              </Routes>
            </Suspense>
          )}
        </ErrorBoundary>
      </main>
      {!needsUser && !["/admin"].includes(path) && <Assistant lang={lang} />}
      <nav className="bottomnav">
        <NavLink to="/" end><span className="ico"><HomeIcon /></span>{t(lang, "home")}</NavLink>
        <NavLink to="/air"><span className="ico"><WindIcon /></span>{lang === "hi" ? "हवा" : "Air"}</NavLink>
        <NavLink to="/act"><span className="ico"><CameraIcon /></span>{t(lang, "act")}</NavLink>
        <NavLink to="/leaderboard"><span className="ico"><TrophyIcon /></span>{t(lang, "leaderboard")}</NavLink>
        <NavLink to="/map"><span className="ico"><MapIcon /></span>{t(lang, "map")}</NavLink>
      </nav>
    </div>
  );
}
