// Anonymous page counts in PostHog (EU). Sent with a plain request, so no tracking script, cookie or recording is loaded.
// What is sent: the page's path and a random number that is forgotten when the tab closes. Never names, places, photos or searches.
import { Capacitor } from "@capacitor/core";

const HOST = "https://eu.i.posthog.com";
const KEY = import.meta.env.VITE_POSTHOG_KEY ?? "phc_vvKYAQdo5yygWYNp39a84QG3R2XJFw4R6pnc3WbvojAH"; // public by design; it can only add events
const native = Capacitor.isNativePlatform();
const asksNotTo = navigator.doNotTrack === "1" || (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
const on = import.meta.env.PROD && KEY !== "off" && !asksNotTo && !navigator.webdriver && (native || location.hostname === "biomantra.vercel.app");

/** A random number for this tab, so ten pages by one visitor are one visit. */
function visit(): string {
  let id = sessionStorage.getItem("visit");
  if (!id) sessionStorage.setItem("visit", id = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, "0")).join(""));
  return id;
}

/** Count one event. It never delays or breaks the page. */
export function count(event: string, more: Record<string, string> = {}): void {
  if (!on) return;
  const path = location.pathname; // without the part after "?", which can hold typed words
  if (path === "/admin") return;
  const properties = { ...more, app: "biomantra", platform: native ? "android" : "web", $pathname: path, $current_url: `https://biomantra.vercel.app${path}`,
    $process_person_profile: false, $geoip_disable: true, $ip: "0.0.0.0" };
  void fetch(`${HOST}/i/v0/e/`, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ api_key: KEY, event, distinct_id: visit(), properties }) }).catch(() => undefined);
}
