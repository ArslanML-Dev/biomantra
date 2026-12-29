// The browser tab, history and search results name the page, not only the site.
import type { Lang } from "./api";

const SITE = "https://biomantra.vercel.app";
const NAMES: Record<string, [string, string]> = {
  "/": ["Know and care for the place you live in", "अपनी जगह को जानें और सँवारें"],
  "/easy": ["Pictures and voice", "चित्र और आवाज़"],
  "/plan": ["Plan my day", "दिन की योजना"],
  "/go": ["Cleaner way", "साफ़ रास्ता"],
  "/week": ["Week ahead", "आगे के 7 दिन"],
  "/roof": ["Your roof", "आपकी छत"],
  "/near": ["Near me", "मेरे पास"],
  "/help": ["What to do", "क्या करें"],
  "/act": ["Report a problem", "समस्या बताएँ"],
  "/reports": ["All reports", "सभी रिपोर्टें"],
  "/map": ["Reports on the map", "नक्शे पर रिपोर्टें"],
  "/community": ["Community", "समुदाय"],
  "/air": ["Air right now", "अभी की हवा"],
  "/about": ["About", "परिचय"],
  "/account": ["Account", "खाता"],
};

/** Sets the tab title, and the main address that search engines should list. */
export function describePage(path: string, lang: Lang): void {
  const name = NAMES[path]?.[lang === "hi" ? 1 : 0];
  document.title = name ? `${name} · Bio Mantra` : "Bio Mantra";
  let link = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "canonical";
    document.head.append(link);
  }
  link.href = SITE + path;
}
