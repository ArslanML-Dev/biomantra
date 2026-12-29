// Sign up, sign in, or set a new password with the recovery code. No email is needed.
import Tabs from "./Tabs";
import { useEffect, useState, type FormEvent } from "react";
import { useFieldErrors } from "./useFieldErrors";
import { chosenPlace, stateOf } from "../places";
import { api, ApiError, type Lang, type Meta, type SignedIn, type User } from "../api";

type Mode = "join" | "in" | "recover";

/** Shows the recovery code once, before going on. */
export function RecoveryCode({ code, lang, onSaved }: { code: string; lang: Lang; onSaved: () => void }) {
  const [copied, setCopied] = useState(false);
  const hi = lang === "hi";
  const copy = () => navigator.clipboard.writeText(code).then(() => setCopied(true)).catch(() => undefined);
  return (
    <div>
      <h2>{hi ? "यह कोड संभालकर रखें" : "Keep this code safe"}</h2>
      <p>{hi ? "पासवर्ड भूलने पर यही कोड काम आएगा। यह दोबारा नहीं दिखेगा।"
        : "If you forget your password, this code lets you set a new one. It is shown only this once."}</p>
      <p className="code">{code}</p>
      <div className="row">
        <button className="btn" onClick={onSaved}>{hi ? "मैंने लिख लिया" : "I've saved it"}</button>
        <button className="plain" onClick={() => void copy()}>{copied ? (hi ? "कॉपी हुआ" : "Copied") : (hi ? "कॉपी करें" : "Copy")}</button>
      </div>
    </div>
  );
}

/** Username and code from an admin's reset link: /account#reset=name:CODE. */
function fromLink(): { username: string; code: string } | null {
  const found = /^#reset=([A-Za-z0-9_.]{3,24}):([A-Z0-9-]{8,40})$/.exec(location.hash);
  return found && { username: found[1], code: found[2] };
}

export default function AccountForm({ lang, title, onDone }: { lang: Lang; title?: string; onDone: (user: User) => void }) {
  const [link] = useState(fromLink);
  const [mode, setMode] = useState<Mode>(link ? "recover" : "join");
  const [states, setStates] = useState<Meta["institutions"]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [second, setSecond] = useState(false); // a new account is made in two short steps
  const [asksCode, setAsksCode] = useState(false); // the password was right and two factor login is on
  const [entered, setEntered] = useState<SignedIn | null>(null);
  const hi = lang === "hi";
  const fields = useFieldErrors(lang);
  useEffect(() => {
    api.meta().then((m) => setStates(m.institutions)).catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => { // the code should not stay in the address bar or the history
    if (link) history.replaceState(history.state, "", location.pathname + location.search);
  }, [link]);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!fields.check(e.currentTarget)) return;
    if (mode === "join" && !second) { setSecond(true); return; }
    const field = new FormData(e.currentTarget);
    const text = (name: string) => String(field.get(name) ?? "");
    const username = text("username").trim();
    setBusy(true);
    setError("");
    try {
      const answer = mode === "in" ? await api.login(username, text("password"), text("second") || undefined)
        : mode === "recover" ? await api.recover(username, text("code"), text("password"), text("second") || undefined)
          : await api.register({ username, password: text("password"), name: text("name"), institution_id: Number(text("state")) });
      if (answer.recovery_code) setEntered(answer); else onDone(answer.user);
    } catch (err) {
      if (err instanceof ApiError && err.status === 428 && !asksCode) setAsksCode(true); // the new field says what to do
      else setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (entered?.recovery_code) return <RecoveryCode code={entered.recovery_code} lang={lang} onSaved={() => onDone(entered.user)} />;

  const first = mode === "join" && !second;
  const button = first ? (hi ? "आगे" : "Next") : { join: hi ? "खाता बनाएँ" : "Create account", in: hi ? "साइन इन करें" : "Sign in", recover: hi ? "नया पासवर्ड रखें" : "Set new password" }[mode];
  const pick = (next: Mode) => { setMode(next); setError(""); setAsksCode(false); setSecond(false); fields.clear(); };
  return (
    <form noValidate onInput={fields.onInput} onSubmit={(e) => void submit(e)}>
      {title && <h2>{title}</h2>}
      <p>{hi ? "खाते से आपकी रिपोर्टें और अंक आपके नाम रहते हैं। ईमेल की ज़रूरत नहीं।" : "An account keeps your reports and points together. No email needed."}</p>
      {mode !== "recover" && (
        <Tabs label={hi ? "खाता" : "Account"}>
          <button type="button" aria-pressed={mode === "join"} onClick={() => pick("join")}>{hi ? "नया खाता" : "New here"}</button>
          <button type="button" aria-pressed={mode === "in"} onClick={() => pick("in")}>{hi ? "मेरा खाता है" : "I have an account"}</button>
        </Tabs>
      )}
      {mode === "join" && <p className="note" aria-live="polite">{hi ? `${second ? 2 : 1} / 2: ${second ? "साइन इन की जानकारी" : "आपके बारे में"}` : `Step ${second ? 2 : 1} of 2: ${second ? "how you sign in" : "about you"}`}</p>}
      {mode === "join" && (
        <div hidden={second}><label>{hi ? "नाम (अंक सूची में सबको दिखेगा)" : "Name (everyone sees it on the points page)"}
          <input name="name" required minLength={2} maxLength={40} autoComplete="nickname" {...fields.mark("name")} />{fields.note("name")}</label>
        <label>{hi ? "राज्य" : "State"}
          <select key={states.length} name="state" required {...fields.mark("state")} defaultValue={stateOf(states, chosenPlace())?.id ?? ""}>
            <option value="" disabled>{hi ? "चुनें" : "Choose one"}</option>
            {states.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>{fields.note("state")}</label></div>
      )}
      <div hidden={first}>
      <label>{hi ? "यूज़रनेम (अंग्रेज़ी अक्षर या अंक)" : "Username (letters and numbers)"}
        <input name="username" defaultValue={link?.username} required minLength={3} maxLength={24} pattern="[A-Za-z0-9][A-Za-z0-9_.]*" autoComplete="username" autoCapitalize="none" spellCheck={false} {...fields.mark("username")} />{fields.note("username")}</label>
      {mode === "recover" && (
        <label>{hi ? "रिकवरी कोड" : "Recovery code"}
          <input name="code" defaultValue={link?.code} required minLength={12} maxLength={40} autoComplete="off" autoCapitalize="characters" spellCheck={false} {...fields.mark("code")} />{fields.note("code")}</label>
      )}
      <label>{mode === "recover" ? (hi ? "नया पासवर्ड (8 या ज़्यादा अक्षर)" : "New password (8 or more characters)") : mode === "join" ? (hi ? "पासवर्ड (8 या ज़्यादा अक्षर)" : "Password (8 or more characters)") : (hi ? "पासवर्ड" : "Password")}
        <input key={mode} name="password" type="password" required minLength={8} maxLength={128} autoComplete={mode === "in" ? "current-password" : "new-password"} {...fields.mark("password")} />{fields.note("password")}</label>
      </div>
      {asksCode && (
        <label>{hi ? "ऐप में दिख रहा 6 अंकों का कोड, या एक बैकअप कोड" : "6-digit code from your authenticator app, or a backup code"}
          <input name="second" required autoFocus minLength={6} maxLength={20} autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} {...fields.mark("second")} />{fields.note("second")}</label>
      )}
      {error && <p className="bad" role="alert">{error}</p>}
      <div className="row">
        <button className="btn" disabled={busy}>{busy ? (hi ? "रुकें…" : "One moment…") : button}</button>
        {second && <button type="button" className="plain" onClick={() => { setSecond(false); setError(""); }}>{hi ? "वापस" : "Back"}</button>}
        {mode === "in" && <button type="button" className="plain" onClick={() => pick("recover")}>{hi ? "पासवर्ड भूल गए?" : "Forgot your password?"}</button>}
        {mode === "recover" && <button type="button" className="plain" onClick={() => pick("in")}>{hi ? "वापस" : "Back"}</button>}
      </div>
      {mode === "recover" && <p className="note">{hi ? "कोड भी खो गया, या लिंक पुराना हो गया? एडमिन नया लिंक दे सकते हैं, जो 24 घंटे चलता है।" : "Lost the code, or the link stopped working? An admin can give you a new link. It works for 24 hours."}</p>}
    </form>
  );
}
