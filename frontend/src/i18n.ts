// English/Hindi UI strings. Forecast reason and tip text come translated from the backend.
import type { Lang } from "./api";

const STRINGS = {
  home: { en: "Today", hi: "आज" },
  air: { en: "Air", hi: "हवा" },
  plan: { en: "Plan", hi: "योजना" },
  act: { en: "Report", hi: "रिपोर्ट करें" },
  reportProblem: { en: "Report a problem", hi: "रिपोर्ट करें" },
  reports: { en: "Reports", hi: "रिपोर्टें" },
  leaderboard: { en: "Community", hi: "समुदाय" },
  about: { en: "About and accuracy", hi: "जानकारी और सटीकता" },
  account: { en: "Your account", hi: "आपका खाता" },
  settings: { en: "Settings", hi: "सेटिंग्स" },
  awareness: { en: "For awareness, not medical advice.", hi: "जागरूकता के लिए, चिकित्सा सलाह नहीं।" },
  loading: { en: "Loading…", hi: "लोड हो रहा है…" },
  waking: {
    en: "The free server is waking up. The first visit can take about a minute.",
    hi: "मुफ़्त सर्वर चालू हो रहा है। पहली बार लगभग एक मिनट लग सकता है।",
  },
  retry: { en: "Try again", hi: "फिर से कोशिश करें" },
  retryIn: { en: "Trying again in", hi: "फिर से कोशिश" },
  staleNote: { en: "Last available forecast", hi: "पिछला उपलब्ध पूर्वानुमान" },
  ask: { en: "Ask Bio Mantra", hi: "बायो मंत्र से पूछें" },
  askHint: { en: "Ask about the air, masks or points", hi: "हवा, मास्क या अंक के बारे में पूछें" },
  askIntro: {
    en: "I know tomorrow's forecast and how the app works. What would you like to know?",
    hi: "मुझे कल का पूर्वानुमान और ऐप की जानकारी है। आप क्या जानना चाहते हैं?",
  },
  aiNote: { en: "Answers can be wrong. For awareness, not medical advice.", hi: "जवाब गलत हो सकते हैं। चिकित्सा सलाह नहीं।" },
  notFound: { en: "This page doesn't exist", hi: "यह पेज मौजूद नहीं है" },
  goHome: { en: "Go to Today", hi: "आज पर जाएँ" },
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
