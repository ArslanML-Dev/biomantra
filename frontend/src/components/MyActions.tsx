// "My submissions": the signed-in user's recent actions with status, points and the server's reasons.
import { useEffect, useState } from "react";
import { api, uploadUrl, type Lang, type MyAction, type User } from "../api";

const LABELS: Record<string, [string, string]> = {
  sapling: ["Sapling", "पौधा"], segregated_bin: ["Segregated bin", "अलग किया कूड़ेदान"],
  cleanup: ["Clean-up", "सफ़ाई"], dumping_report: ["Dumping report", "कचरा रिपोर्ट"],
};

export default function MyActions({ lang, user }: { lang: Lang; user: User }) {
  const [rows, setRows] = useState<MyAction[] | null>(null);
  const [error, setError] = useState("");
  const hi = lang === "hi";
  useEffect(() => { api.myActions(user.id).then(setRows).catch((e: Error) => setError(e.message)); }, [user.id]);

  return (
    <div className="card fadein">
      <div className="eyebrow">{hi ? "मेरी प्रविष्टियाँ" : "My submissions"}</div>
      {error && <p className="error">{error}</p>}
      {rows && rows.length === 0 && <p className="muted">{hi ? "अभी कोई प्रविष्टि नहीं। ऊपर से पहला कदम उठाएँ।" : "Nothing yet. Your first verified action will show here."}</p>}
      {!rows && !error && <div className="skel bar-skel" />}
      {rows && rows.length > 0 && (
        <ul className="mine">
          {rows.map((r) => (
            <li key={r.id}>
              <img src={uploadUrl(r.photo_url)} alt="" loading="lazy" />
              <div>
                <div className="spread"><strong>{LABELS[r.action_type]?.[hi ? 1 : 0] ?? r.action_type}</strong>
                  <span className={`status ${r.status}`}>{r.status.replace("_", " ")}</span></div>
                <div className="muted">{new Date(r.server_time).toLocaleString()} · +{r.points} {hi ? "अंक" : "pts"}</div>
                <div className="muted small">{r.reasons.join(" · ")}</div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
