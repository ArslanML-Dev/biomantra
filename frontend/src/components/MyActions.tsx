// What this person has sent so far, with the result and the reasons.
import { useEffect, useState } from "react";
import { dateTime } from "../air";
import { api, uploadUrl, type Lang, type MyAction, type User } from "../api";

const LABELS: Record<string, [string, string]> = {
  sapling: ["Sapling", "पौधा"], segregated_bin: ["Sorted waste", "अलग किया कचरा"],
  cleanup: ["Clean-up", "सफ़ाई"], dumping_report: ["Dumped waste", "कचरे की रिपोर्ट"],
};
const STATUS: Record<MyAction["status"], [string, string]> = {
  approved: ["Counted", "मंज़ूर"], needs_review: ["Being checked", "जाँच में"], rejected: ["Not counted", "मंज़ूर नहीं"],
};

export default function MyActions({ lang, user }: { lang: Lang; user: User }) {
  const [rows, setRows] = useState<MyAction[] | null>(null);
  const [error, setError] = useState("");
  const i = lang === "hi" ? 1 : 0;
  useEffect(() => { api.myActions(user.id).then(setRows).catch((e: Error) => setError(e.message)); }, [user.id]);

  return (
    <section className="band rule">
      <div className="wrap">
        <h2>{i ? "आपने जो भेजा" : "What you have sent"}</h2>
        {error && <p className="bad" role="alert">{error}</p>}
        {!rows && !error && <div className="skel" />}
        {rows?.length === 0 && <p>{i ? "अभी कुछ नहीं। आपकी पहली फ़ोटो यहाँ दिखेगी।" : "Nothing yet. Your first photo will show here."}</p>}
        <ul className="sent">
          {rows?.map((r) => (
            <li key={r.id}>
              <img src={uploadUrl(r.photo_url)} alt="" loading="lazy" />
              <div>
                <h3>{LABELS[r.action_type]?.[i] ?? r.action_type}</h3>
                <p className={r.status === "approved" ? "good" : r.status === "rejected" ? "bad" : ""}>{STATUS[r.status][i]}{r.points > 0 && (i ? `, ${r.points} अंक` : `, ${r.points} points`)}</p>
                <p className="note">{dateTime(r.server_time, lang)}. {r.reasons.join(". ")}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
