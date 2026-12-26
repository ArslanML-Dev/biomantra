// What the signed-in person sees, follows and joins, shared by every page that shows a report; and their unread news.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { api, type Hotspot, type Lang, type MarkKind, type MyMarks, type Update, type User } from "./api";
import { useToast } from "./components/Toast";

const NONE: MyMarks = { marks: {}, drives: [], sent: [] };
const READ_KEY = "updatesRead"; // time of the newest update already seen on this device

type Shared = {
  mine: MyMarks; updates: Update[]; unread: number; markRead: () => void;
  /** Counts that changed on this device since the public list was loaded (that list may be 30 s old). */
  fresh: (spot: Hotspot) => Hotspot;
  toggle: (spot: Hotspot, kind: MarkKind) => Promise<void>;
  join: (spot: Hotspot) => Promise<void>;
};
const Marks = createContext<Shared | null>(null);
export const useMarks = (): Shared => useContext(Marks)!;

export function MarksProvider({ user, lang, children }: { user: User | null | undefined; lang: Lang; children: ReactNode }) {
  const [mine, setMine] = useState(NONE);
  const [updates, setUpdates] = useState<Update[]>([]);
  const [read, setRead] = useState(() => localStorage.getItem(READ_KEY) ?? "");
  const [changed, setChanged] = useState<Record<number, Partial<Hotspot>>>({});
  const toast = useToast(), go = useNavigate(), path = useLocation();
  const id = user?.id;

  useEffect(() => {
    setMine(NONE);
    setUpdates([]);
    if (!id) return;
    let live = true;
    api.myMarks().then((m) => live && setMine(m)).catch(() => undefined);
    const load = () => api.updates().then((u) => live && setUpdates(u)).catch(() => undefined);
    void load();
    const again = () => { if (document.visibilityState === "visible") void load(); };
    document.addEventListener("visibilitychange", again);
    return () => { live = false; document.removeEventListener("visibilitychange", again); };
  }, [id]);

  /** True when signed in; otherwise go to the account page and come back here afterwards. */
  const ready = useCallback(() => {
    if (id) return true;
    toast(lang === "hi" ? "पहले साइन इन करें" : "Sign in first, then come back to this");
    go("/account", { state: { back: path.pathname + path.search } });
    return false;
  }, [id, lang, path, go, toast]);

  const shared = useMemo<Shared>(() => ({
    mine, updates,
    unread: updates.filter((u) => u.at > read).length,
    markRead: () => { if (updates[0] && updates[0].at > read) { localStorage.setItem(READ_KEY, updates[0].at); setRead(updates[0].at); } },
    fresh: (spot) => ({ ...spot, ...changed[spot.id] }),
    toggle: async (spot, kind) => {
      if (!ready()) return;
      const had = mine.marks[spot.id] ?? [], on = !had.includes(kind), step = on ? 1 : -1, before = changed[spot.id];
      // Show it at once; the server's answer replaces it, and a refusal puts it back.
      setMine((m) => ({ ...m, marks: { ...m.marks, [spot.id]: on ? [...had, kind] : had.filter((k) => k !== kind) } }));
      setChanged((c) => ({ ...c, [spot.id]: { ...before, ...(kind === "seen" && { seen: spot.seen + step }), ...(kind === "dirty" && { dirty_again: spot.dirty_again + step }) } }));
      try {
        const answer = await api.mark(spot.id, kind, on);
        setMine((m) => ({ ...m, marks: { ...m.marks, [spot.id]: answer.mine } }));
        setChanged((c) => ({ ...c, [spot.id]: { ...c[spot.id], seen: answer.seen, ...(!spot.open && { dirty_again: answer.dirty }) } }));
      } catch (e) {
        setMine((m) => ({ ...m, marks: { ...m.marks, [spot.id]: had } }));
        setChanged((c) => ({ ...c, [spot.id]: before ?? {} }));
        toast((e as Error).message, "bad");
      }
    },
    join: async (spot) => {
      if (!spot.drive || !ready()) return;
      const drive = spot.drive, coming = !mine.drives.includes(drive.id);
      const show = (on: boolean, going: number) => {
        setMine((m) => ({ ...m, drives: on ? [...m.drives.filter((d) => d !== drive.id), drive.id] : m.drives.filter((d) => d !== drive.id) }));
        setChanged((c) => ({ ...c, [spot.id]: { ...c[spot.id], drive: { ...drive, going } } }));
      };
      show(coming, drive.going + (coming ? 1 : -1));
      try {
        const { going, joined } = await api.joinDrive(drive.id, coming);
        show(joined, going);
      } catch (e) { show(!coming, drive.going); toast((e as Error).message, "bad"); }
    },
  }), [mine, updates, read, changed, ready, toast]);
  return <Marks.Provider value={shared}>{children}</Marks.Provider>;
}
