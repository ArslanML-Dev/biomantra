import { Capacitor } from "@capacitor/core";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "@fontsource-variable/anek-latin/wdth.css";
import "@fontsource-variable/anek-devanagari/wght.css";
import App from "./App";
import { wakeServer } from "./api";
import { ToastProvider } from "./components/Toast";
import { ThemeProvider } from "./theme";
import "./styles.css";

// After an update the old page files are gone from the site. Load the new version instead of showing an error, but not in a loop.
window.addEventListener("vite:preloadError", (e) => {
  const last = Number(sessionStorage.getItem("reloaded") ?? 0);
  if (!navigator.onLine || Date.now() - last < 60_000) return;
  sessionStorage.setItem("reloaded", String(Date.now()));
  e.preventDefault();
  location.reload();
});

wakeServer(); // start waking the free backend while the page is still loading

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <ThemeProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </ThemeProvider>
    </BrowserRouter>
  </StrictMode>,
);

// On the website, keep a copy so it opens without internet and can be added to the home screen. The phone app already has its files.
if (import.meta.env.PROD && "serviceWorker" in navigator && !Capacitor.isNativePlatform()) {
  navigator.serviceWorker.register("/sw.js").then(() => navigator.serviceWorker.ready).then(() => document.fonts.ready).then(async () => {
    const used = performance.getEntriesByType("resource").map((e) => new URL(e.name)).filter((u) => u.origin === location.origin && u.pathname.startsWith("/assets/"));
    const copy = await caches.open("biomantra-2");
    await Promise.all(used.map(async (u) => { if (!await copy.match(u.pathname)) await copy.add(u.pathname); }));
  }).catch(() => undefined);
}
