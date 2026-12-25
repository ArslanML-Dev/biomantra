// "Who are you?": choose a demo user from /meta before sending a photo.
import { useEffect, useState } from "react";
import { api, type Lang, type User } from "../api";
import { t } from "../i18n";

export default function UserPicker({ lang, onPick }: { lang: Lang; onPick: (u: User) => void }) {
  const [users, setUsers] = useState<User[]>([]);
  const [error, setError] = useState("");
  const load = () => { setError(""); api.meta().then((m) => setUsers(m.users)).catch((e: Error) => setError(e.message)); };
  useEffect(load, []);

  return (
    <div className="page narrow">
      <h1>{lang === "hi" ? "आप कौन हैं?" : "Who are you?"}</h1>
      <p>{lang === "hi" ? "अंक इसी नाम पर जुड़ेंगे।" : "Your points go to this name."}</p>
      {error && <div role="alert"><p className="bad">{error}</p><button className="btn" onClick={load}>{t(lang, "retry")}</button></div>}
      {!users.length && !error && <p>{t(lang, "loading")}</p>}
      <ul className="rows">
        {users.map((u) => <li key={u.id}><button onClick={() => onPick(u)}><strong>{u.name}</strong><span>{u.institution}</span></button></li>)}
      </ul>
    </div>
  );
}
