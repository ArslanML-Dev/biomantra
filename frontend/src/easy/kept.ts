// Remembers on this device that someone uses the picture view, so the site opens there again.
const KEY = "easy";
export const opensEasy = (): boolean => localStorage.getItem(KEY) === "1";
export const keepEasy = (on: boolean): void => { if (on) localStorage.setItem(KEY, "1"); else localStorage.removeItem(KEY); };
