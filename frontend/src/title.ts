// The browser tab, history and search results name the page, not only the site.
import type { Lang } from "./api";

const SITE = "https://biomantra.vercel.app";
const NAMES: Record<string, [string, string]> = {
  "/": ["Level up where you live", "अपनी जगह को लेवल अप करो"],
  "/easy": ["Pictures and voice", "चित्र और आवाज़"],
  "/plan": ["Plan my day", "दिन की योजना"],
  "/learn": ["Experts, in plain words", "विशेषज्ञ, आसान शब्दों में"],
  "/week": ["Week ahead", "आगे के 7 दिन"],
  "/roof": ["Your roof", "आपकी छत"],
  "/near": ["Hospitals and chemists near you", "पास के अस्पताल और दवा दुकान"],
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
