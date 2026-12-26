// Keeps an unfinished report on this device for a day, with the photo taken before a clean-up. Nothing is sent.
export type Draft = { type: string; place: string; before: Blob | null; at: number };
const DAY = 24 * 3600 * 1000;

/** Run one job on the browser's small database. Private windows may refuse it; then there is simply no draft. */
function store<T>(mode: IDBTransactionMode, job: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return new Promise((done) => {
    const open = indexedDB.open("biomantra", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("drafts");
    open.onerror = () => done(undefined);
    open.onsuccess = () => {
      const work = open.result.transaction("drafts", mode), ask = job(work.objectStore("drafts"));
      work.oncomplete = () => { open.result.close(); done(ask.result); };
      work.onerror = work.onabort = () => { open.result.close(); done(undefined); };
    };
  });
}

export const saveDraft = (d: Omit<Draft, "at">) => store("readwrite", (s) => s.put({ ...d, at: Date.now() }, "report"));
export const clearDraft = () => store("readwrite", (s) => s.delete("report"));
export async function loadDraft(): Promise<Draft | null> {
  const d = await store<Draft | undefined>("readonly", (s) => s.get("report") as IDBRequest<Draft | undefined>);
  return d && Date.now() - d.at < DAY ? d : null;
}
