// Every device where this account is signed in, and buttons to sign them out.
import { useCallback, useEffect, useState } from "react";
import { dateTime } from "../air";
import { api, type Device, type Lang } from "../api";
import Problem from "./Problem";
import { useToast } from "./Toast";

export default function Devices({ lang }: { lang: Lang }) {
  const hi = lang === "hi";
  const [list, setList] = useState<Device[] | null>(null);
  const [error, setError] = useState("");
  const toast = useToast();
  const load = useCallback(() => { setError(""); api.devices().then(setList).catch((e: Error) => setError(e.message)); }, []);
  useEffect(load, [load]);
  /** Take it off the list at once; load the real list again if the server says no. */
  const end = (id?: string) => {
    setList((all) => all?.filter((d) => d.here || (id && d.id !== id)) ?? null);
    api.endDevices(id).then(() => toast(hi ? "साइन आउट हो गया" : "Signed out", "good")).catch((e: Error) => { toast(e.message, "bad"); load(); });
  };
  const others = list?.filter((d) => !d.here).length ?? 0;
  return (
    <details className="devices">
      <summary>{hi ? "साइन इन किए हुए डिवाइस" : "Signed-in devices"}{list && ` (${list.length})`}</summary>
      {error && <Problem text={error} lang={lang} onRetry={load} />}
      <ul>
        {list?.map((d) => (
          <li key={d.id}><span><strong>{d.device}</strong><small>{d.here ? (hi ? "यही डिवाइस" : "This device") : d.seen_at ? (hi ? `आख़िरी बार ${dateTime(d.seen_at, lang)}` : `Last used ${dateTime(d.seen_at, lang)}`) : ""}</small></span>
            {!d.here && <button className="plain" onClick={() => end(d.id)}>{hi ? "साइन आउट" : "Sign out"}</button>}</li>
        ))}
      </ul>
      {others > 1 && <button className="plain" onClick={() => end()}>{hi ? "बाकी सभी से साइन आउट" : "Sign out all others"}</button>}
    </details>
  );
}
