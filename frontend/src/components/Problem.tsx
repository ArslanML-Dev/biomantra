// What went wrong, with a button to try again.
import type { Lang } from "../api";
import { t } from "../i18n";

export default function Problem({ text, lang, onRetry }: { text: string; lang: Lang; onRetry: () => void }) {
  return <div className="problembox" role="alert"><p className="bad">{text}</p><button className="btn quiet" onClick={onRetry}>{t(lang, "retry")}</button></div>;
}
