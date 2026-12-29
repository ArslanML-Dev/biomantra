// Your account: who you are, what you have sent, signing out and deleting the account.
import { useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { api, type Lang, type User } from "../api";
import AccountForm from "../components/AccountForm";
import Devices from "../components/Devices";
import HoldButton from "../components/HoldButton";
import { useFieldErrors } from "../components/useFieldErrors";
import MyActions from "../components/MyActions";
import TwoFactor from "../components/TwoFactor";
import Updates from "../components/Updates";
import Sky from "../components/Sky";

/** Asks for the password, then deletes the account. */
function DeleteForm({ lang, onDeleted }: { lang: Lang; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const hi = lang === "hi";
  const fields = useFieldErrors(lang);
  const form = useRef<HTMLFormElement>(null);
  const remove = () => {
    if (!form.current || !fields.check(form.current)) return;
    api.deleteAccount(password).then(onDeleted).catch((err: Error) => setError(err.message));
  };
  if (!open) return <button className="plain" onClick={() => setOpen(true)}>{hi ? "खाता मिटाएँ" : "Delete account"}</button>;
  return (
    <form ref={form} noValidate onInput={fields.onInput} onSubmit={(e) => e.preventDefault()}>
      <h2>{hi ? "खाता मिटाएँ?" : "Delete your account?"}</h2>
      <p>{hi ? "आपका नाम, यूज़रनेम और पासवर्ड हट जाएँगे। भेजी हुई फ़ोटो बिना नाम के रहेंगी। यह वापस नहीं हो सकता।"
        : "Your name, username and password are removed. Photos you sent stay, without your name. This can't be undone."}</p>
      <label>{hi ? "पासवर्ड" : "Password"}
        <input name="password" type="password" required {...fields.mark("password")} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />{fields.note("password")}</label>
      {error && <p className="bad" role="alert">{error}</p>}
      <div className="row">
        <HoldButton hint={hi ? "मिटाने के लिए दबाए रखें" : "Press and hold to delete"} onDone={remove}>{hi ? "खाता मिटाएँ" : "Delete account"}</HoldButton>
        <button type="button" className="plain" onClick={() => setOpen(false)}>{hi ? "रहने दें" : "Keep it"}</button>
      </div>
    </form>
  );
}

export default function Account({ lang, user, onUser }: { lang: Lang; user: User | null; onUser: (user: User | null) => void }) {
  const hi = lang === "hi";
  const [error, setError] = useState("");
  const back = (useLocation().state as { back?: string } | null)?.back; // the page that asked them to sign in
  const go = useNavigate();
  if (!user) return <><Sky title={hi ? "आपका खाता" : "Your account"} /><div className="page narrow"><AccountForm lang={lang} onDone={(u) => { onUser(u); if (back) go(back, { replace: true }); }} /></div></>;
  const signOut = () => api.logout().then(() => onUser(null)).catch((e: Error) => setError(e.message));
  return (
    <>
      <Sky title={user.name}>
          <p>{hi ? `${user.institution}, यूज़रनेम ${user.username}` : `${user.institution}, signed in as ${user.username}`}</p>
          {error && <p className="bad" role="alert">{error}</p>}
          <div className="row">
            <Link className="btn" to="/act">{hi ? "फ़ोटो भेजें" : "Send a photo"}</Link>
            {user.role !== "member" && <Link className="btn quiet" to="/admin">{hi ? "स्टाफ़ पेज" : "Staff page"}</Link>}
            <Link className="plain" to="/community?by=people">{hi ? "अंक देखें" : "See points"}</Link>
            <button className="plain" onClick={() => void signOut()}>{hi ? "साइन आउट" : "Sign out"}</button>
          </div>
      </Sky>
      <div className="page">
        <aside>
          <h2>{hi ? "आपकी जानकारी" : "What we keep"}</h2>
          <p>{hi ? "नाम, यूज़रनेम, विभाग, और हर फ़ोटो का समय और जगह। साइन इन बनाए रखने के लिए एक कुकी। पेज कितनी बार खुले और कितनी फ़ोटो भेजी गईं, यह बिना नाम और जगह के गिनते हैं। कोई विज्ञापन नहीं।"
            : "Your name, username and department, and the time and place of each photo. One cookie keeps you signed in. We count page visits and photos sent, without your name or location. No ads."}</p>
          <TwoFactor lang={lang} />
          <Devices lang={lang} />
          <DeleteForm lang={lang} onDeleted={() => onUser(null)} />
        </aside>
      </div>
      <Updates lang={lang} />
      <MyActions lang={lang} />
    </>
  );
}
