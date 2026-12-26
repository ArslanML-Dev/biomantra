// What this person has sent so far, with the result and the reasons.
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { dateTime } from "../air";
import { ACTIONS_PAGE, api, uploadUrl, type Lang, type MyAction } from "../api";
import Problem from "./Problem";
import { KIND_NAMES } from "./ReportSteps";

const LABELS: Record<string, [string, string]> = {
  sapling: ["Sapling", "पौधा"], segregated_bin: ["Sorted waste", "अलग किया कचरा"],
  cleanup: ["Clean-up", "सफ़ाई"], dumping_report: ["Dumped waste", "कचरे की रिपोर्ट"],
};
const STATUS: Record<MyAction["status"], [string, string]> = {
  approved: ["Counted", "मंज़ूर"], needs_review: ["Being checked", "जाँच में"], rejected: ["Not counted", "मंज़ूर नहीं"],
};

export default function MyActions({ lang }: { lang: Lang }) {
  const [rows, setRows] = useState<MyAction[] | null>(null);
  const [error, setError] = useState("");
  const i = lang === "hi" ? 1 : 0;
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  /** The first page, or the next one when there are rows already. */
  const load = useCallback((before?: number) => {
    setError("");
    setBusy(true);
    api.myActions(before).then((page) => { setRows((old) => (before && old ? [...old, ...page] : page)); setMore(page.length === ACTIONS_PAGE); })
      .catch((e: Error) => setError(e.message)).finally(() => setBusy(false));
  }, []);
  useEffect(() => load(), [load]);

  return (
    <section className="band rule">
      <div className="wrap">
        <h2>{i ? "आपने जो भेजा" : "What you have sent"}</h2>
        {error && <Problem text={error} lang={lang} onRetry={() => load(rows?.at(-1)?.id)} />}
        {!rows && !error && <div className="sent" aria-busy="true"><div className="skel card" /><div className="skel card" /></div>}
        {rows?.length === 0 && <p>{i ? "अभी कुछ नहीं। आपकी पहली फ़ोटो यहाँ दिखेगी।" : "Nothing yet. Your first photo will show here."}</p>}
        <ul className="sent">
          {rows?.map((r) => (
            <li key={r.id}>
              <img src={uploadUrl(r.photo_url, true)} alt="" loading="lazy" width={96} height={96} />
              <div>
                <h3>{r.report_kind && r.action_type === "dumping_report" ? KIND_NAMES[r.report_kind][i] : LABELS[r.action_type]?.[i] ?? r.action_type}</h3>
                <p className={r.status === "approved" ? "good" : r.status === "rejected" ? "bad" : ""}>{STATUS[r.status][i]}{r.points > 0 && (i ? `, ${r.points} अंक` : `, ${r.points} points`)}</p>
                <p className="note">{dateTime(r.server_time, lang)}. {r.reasons.join(". ")}</p>
                {r.report_id && <Link className="plain" to={`/reports?id=${r.report_id}`}>{i ? "देखें कहाँ तक पहुँचा" : "See how far it is"}</Link>}
              </div>
            </li>
          ))}
        </ul>
        {more && !error && <button className="btn quiet" disabled={busy} onClick={() => load(rows?.at(-1)?.id)}>{i ? "और दिखाएँ" : "Show more"}</button>}
      </div>
    </section>
  );
}
