// English/Hindi UI strings. Forecast reason and tip text come translated from the backend.
import type { Lang } from "./api";

const STRINGS = {
  home: { en: "Home", hi: "होम" },
  act: { en: "Act", hi: "कार्य" },
  leaderboard: { en: "Leaderboard", hi: "लीडरबोर्ड" },
  map: { en: "Map", hi: "नक्शा" },
  about: { en: "About", hi: "जानकारी" },
  admin: { en: "Admin", hi: "एडमिन" },
  tomorrow: { en: "Tomorrow · PM2.5, 24-hour average", hi: "कल · PM2.5, 24 घंटे का औसत" },
  now: { en: "Now", hi: "अभी" },
  takeAction: { en: "Take action", hi: "कदम उठाएँ" },
  whoAreYou: { en: "Who are you?", hi: "आप कौन हैं?" },
  loading: { en: "Loading…", hi: "लोड हो रहा है…" },
  waking: {
    en: "Waking up the free server… the first visit can take about a minute.",
    hi: "मुफ़्त सर्वर चालू हो रहा है… पहली बार लगभग एक मिनट लग सकता है।",
  },
  retry: { en: "Try again", hi: "फिर से कोशिश करें" },
  staleNote: { en: "Last available forecast", hi: "पिछला उपलब्ध पूर्वानुमान" },
  users: { en: "Users", hi: "उपयोगकर्ता" },
  institutions: { en: "Institutions", hi: "संस्थान" },
  thisWeek: { en: "this week", hi: "इस हफ़्ते" },
  total: { en: "total", hi: "कुल" },
  goal: { en: "goal", hi: "लक्ष्य" },
  switchUser: { en: "Switch user", hi: "उपयोगकर्ता बदलें" },
  hello: { en: "Hello", hi: "नमस्ते" },
  settings: { en: "Settings", hi: "सेटिंग्स" },
  typicalError: { en: "Typical error", hi: "सामान्य त्रुटि" },
  liveOnly: { en: "Live camera only · time and location are verified", hi: "केवल लाइव कैमरा · समय और स्थान की जाँच होती है" },
} as const;

export type StringKey = keyof typeof STRINGS;

const CATEGORY_HI: Record<string, string> = {
  Good: "अच्छी", Satisfactory: "संतोषजनक", "Moderately polluted": "मध्यम प्रदूषित",
  Poor: "खराब", "Very poor": "बहुत खराब", Severe: "गंभीर",
};

/** CPCB category name in the chosen language (the backend sends English). */
export const categoryName = (lang: Lang, category: string): string =>
  lang === "hi" ? CATEGORY_HI[category] ?? category : category;

/** Look up a UI string in the chosen language. */
export const t = (lang: Lang, key: StringKey): string => STRINGS[key][lang];
