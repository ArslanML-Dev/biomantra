// Two factor login on the account page: turn it on with an authenticator app, keep the backup codes, turn it off.
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { api, type Lang } from "../api";
import { qrModules, qrPath } from "../qr";
import { useFieldErrors } from "./useFieldErrors";
import { useToast } from "./Toast";

type Step = "closed" | "password" | "scan" | "codes" | "off";

/** The key as a picture the authenticator app can scan. */
function KeyPicture({ uri, label }: { uri: string; label: string }) {
  const [path, size] = useMemo(() => { const m = qrModules(uri); return [qrPath(m), m.length + 8]; }, [uri]);
  return <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges"><rect width={size} height={size} fill="#fff" /><path d={path} fill="#000" /></svg>;
}

export default function TwoFactor({ lang }: { lang: Lang }) {
  const hi = lang === "hi";
  const [now, setNow] = useState<{ on: boolean; codes_left: number } | null>(null);
  const [step, setStep] = useState<Step>("closed");
  const [key, setKey] = useState({ secret: "", uri: "" });
  const [codes, setCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fields = useFieldErrors(lang);
  const toast = useToast();
  useEffect(() => { api.twoFactor().then(setNow).catch(() => undefined); }, []); // without an answer the part stays hidden
  if (!now) return null;

  const go = (next: Step) => { setStep(next); setError(""); fields.clear(); };
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!fields.check(e.currentTarget)) return;
    const form = new FormData(e.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "");
    setBusy(true);
    setError("");
    try {
      if (step === "password") { setKey(await api.twoFactorStart(text("password"))); go("scan"); }
      else if (step === "scan") {
        const { backup_codes } = await api.twoFactorConfirm(text("code"));
        setCodes(backup_codes);
        setNow({ on: true, codes_left: backup_codes.length });
        go("codes");
      } else {
        await api.twoFactorOff(text("password"), text("code"));
        setNow({ on: false, codes_left: 0 });
        go("closed");
        toast(hi ? "दो चरण वाला साइन-इन बंद है।" : "Two factor login is off.");
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const copy = () => navigator.clipboard.writeText(codes.join("\n")).then(() => toast(hi ? "कॉपी हुआ" : "Copied")).catch(() => undefined);

  const password = (
    <label>{hi ? "पासवर्ड" : "Password"}
      <input key="password" name="password" type="password" required autoComplete="current-password" {...fields.mark("password")} />{fields.note("password")}</label>
  );
  const code = (label: string, digits: boolean) => (
    <label>{label}
      <input key={step} name="code" required minLength={6} maxLength={20} inputMode={digits ? "numeric" : undefined} autoComplete="one-time-code" autoCapitalize="characters" spellCheck={false} {...fields.mark("code")} />{fields.note("code")}</label>
  );
  const buttons = (go_on: string) => (
    <>
      {error && <p className="bad" role="alert">{error}</p>}
      <div className="row">
        <button className="btn" disabled={busy}>{busy ? (hi ? "रुकें…" : "One moment…") : go_on}</button>
        <button type="button" className="plain" onClick={() => go("closed")}>{hi ? "रहने दें" : "Cancel"}</button>
      </div>
    </>
  );

  return (
    <section className="twofactor">
      <h2>{hi ? "दो चरण वाला साइन-इन" : "Two factor login"}</h2>
      {step === "closed" && (now.on ? (
        <>
          <p>{hi ? `चालू है। साइन इन पर ऐप का कोड भी लगेगा। बचे हुए बैकअप कोड: ${now.codes_left}.` : `On. Signing in also needs a code from your authenticator app. Backup codes left: ${now.codes_left}.`}</p>
          {now.codes_left < 3 && <p className="bad">{hi ? "बैकअप कोड कम बचे हैं। नए कोड के लिए इसे बंद करके फिर चालू करें।" : "You are running out of backup codes. Turn this off and on again to get new ones."}</p>}
          <button className="plain" onClick={() => go("off")}>{hi ? "बंद करें" : "Turn off"}</button>
        </>
      ) : (
        <>
          <p>{hi ? "चाहें तो पासवर्ड के साथ फ़ोन के ऐप का कोड भी माँगें। तब केवल पासवर्ड जानकर कोई अंदर नहीं आ सकता।" : "If you like, ask for a code from your phone as well as your password. Then a stolen password alone is not enough."}</p>
          <button className="plain" onClick={() => go("password")}>{hi ? "चालू करें" : "Turn on"}</button>
        </>
      ))}
      {step === "codes" && (
        <>
          <p>{hi ? "चालू हो गया। फ़ोन खो जाए तो ये कोड काम आएँगे। हर कोड एक बार चलता है, और ये दोबारा नहीं दिखेंगे।" : "It's on. If you lose your phone, sign in with one of these backup codes. Each works once, and they are shown only now."}</p>
          <ul className="backup">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
          <div className="row">
            <button className="btn" onClick={() => { setCodes([]); go("closed"); }}>{hi ? "मैंने लिख लिए" : "I've saved them"}</button>
            <button className="plain" onClick={() => void copy()}>{hi ? "कॉपी करें" : "Copy"}</button>
          </div>
        </>
      )}
      {(step === "password" || step === "scan" || step === "off") && (
        <form key={step} noValidate onInput={fields.onInput} onSubmit={(e) => void submit(e)}>
          {step === "password" && <>{password}{buttons(hi ? "आगे बढ़ें" : "Continue")}</>}
          {step === "scan" && (
            <>
              <p>{hi ? "Google Authenticator जैसे ऐप से यह चित्र स्कैन करें। इसी फ़ोन पर हैं तो नीचे का लिंक खोलें या कुंजी लिखें।" : "Scan this with an app such as Google Authenticator. On this same phone, open the link below or type the key."}</p>
              <KeyPicture uri={key.uri} label={hi ? "ऐप के लिए QR कोड" : "QR code for the authenticator app"} />
              <p><a href={key.uri}>{hi ? "ऐप में खोलें" : "Open in the app"}</a></p>
              <p className="note key">{key.secret.replace(/(.{4})(?=.)/g, "$1 ")}</p>
              {code(hi ? "ऐप में दिख रहा 6 अंकों का कोड" : "The 6-digit code the app shows", true)}
              {buttons(hi ? "चालू करें" : "Turn on")}
            </>
          )}
          {step === "off" && <>{password}{code(hi ? "ऐप का कोड या एक बैकअप कोड" : "Code from the app, or a backup code", false)}{buttons(hi ? "बंद करें" : "Turn off")}</>}
        </form>
      )}
    </section>
  );
}
