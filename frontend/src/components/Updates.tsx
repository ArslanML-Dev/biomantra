// News on the reports a person sent or follows, and on their photos.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { dateTime, dayMonth } from "../air";
import type { Lang, Update } from "../api";
import { useMarks } from "../marks";

/** One line of news in plain words. */
function line(u: Update, hi: boolean): string {
  const lang: Lang = hi ? "hi" : "en";
  switch (u.kind) {
    case "assign": return hi ? `${u.note} इसे साफ़ करेंगे` : `${u.note} will clean it`;
    case "fixed": return hi ? "ठीक किया गया, सबूत की फ़ोटो बाकी है" : "Fixed, waiting for a proof photo";
    case "reopen": return hi ? "फिर से खोली गई" : "Opened again";
    case "clean": return hi ? "अब साफ़ है" : "It is clean now";
    case "drive": return hi ? `सफ़ाई का दिन: ${dateTime(u.note, lang)}` : `Clean-up day on ${dateTime(u.note, lang)}`;
    case "drive_off": return hi ? "सफ़ाई का दिन रद्द हुआ" : "The clean-up day was called off";
    case "approved": return hi ? `आपकी फ़ोटो मंज़ूर हुई, ${u.note} अंक` : `Your photo was approved, ${u.note} points`;
    case "rejected": return hi ? "आपकी फ़ोटो मंज़ूर नहीं हुई" : "Your photo was not approved";
  }
}

export default function Updates({ lang }: { lang: Lang }) {
  const hi = lang === "hi";
  const { updates, unread, markRead } = useMarks();
  const [fresh, setFresh] = useState(0); // how many were new when the page opened
  useEffect(() => { if (unread) { setFresh(unread); markRead(); } }, [unread]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="band rule">
      <div className="wrap">
        <h2>{hi ? "ताज़ा ख़बर" : "Updates"}</h2>
        {updates.length === 0 && <p>{hi ? "आपकी और जिन रिपोर्टों की आप ख़बर रखते हैं, उनमें कुछ बदलेगा तो यहाँ दिखेगा।" : "When something changes on a report you sent or follow, you'll see it here."}</p>}
        {updates.length > 0 && (
          <ul className="news">
            {updates.map((u, i) => {
              const place = u.place || (u.report_id ? (hi ? `रिपोर्ट ${u.report_id}` : `Report ${u.report_id}`) : hi ? "आपकी फ़ोटो" : "Your photo");
              return (
                <li key={`${u.kind}${u.report_id}${u.at}`} className={i < fresh ? "new" : undefined}>
                  <time dateTime={u.at}>{dayMonth(u.at, lang)}</time>
                  <span><strong>{line(u, hi)}</strong>{u.report_id ? <Link to={`/reports?id=${u.report_id}`}>{place}</Link> : place}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
