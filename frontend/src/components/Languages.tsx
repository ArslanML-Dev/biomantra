// The language button in the header: the phone's own list opens from it, each name written the way its readers write it.
import type { Lang } from "../api";
import { TONGUES, setTongue, useTongue } from "../tongue";

const SHORT: Record<string, string> = { en: "EN", hi: "हिं", bn: "বাং", mr: "मरा", te: "తెలు", ta: "தமி", gu: "ગુજ", ur: "اردو", kn: "ಕನ್ನ", or: "ଓଡ଼ି", ml: "മല", pa: "ਪੰਜਾ" };

export default function Languages({ lang, onLang }: { lang: Lang; onLang: (lang: Lang) => void }) {
  const now = useTongue() ?? lang;
  const pick = (code: string) => {
    onLang(code === "hi" ? "hi" : "en"); // also clears an extra language
    setTongue(code);
  };
  return (
    <label className="languages" translate="no" title="Language · भाषा">
      <span aria-hidden="true" lang={now}>{SHORT[now]}</span>
      <select value={now} onChange={(e) => pick(e.target.value)} aria-label="Language · भाषा">
        <option value="en" lang="en">English</option>
        <option value="hi" lang="hi">हिंदी</option>
        {TONGUES.map(([code, name]) => <option key={code} value={code} lang={code}>{name}</option>)}
      </select>
    </label>
  );
}
