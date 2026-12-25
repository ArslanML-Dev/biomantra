// How far a report has come: photo sent, photo checked, assigned, fixed, proof photo.
import type { Hotspot, Lang } from "../api";

export const STEPS: [string, string][] = [
  ["Photo sent", "फ़ोटो भेजी गई"], ["Photo checked", "फ़ोटो जाँची गई"], ["Assigned", "ज़िम्मेदारी दी गई"],
  ["Fixed", "ठीक किया गया"], ["Proof photo", "सबूत की फ़ोटो"],
];

/** Number of steps done, 1 to 5. A report is only listed after its photo was checked, so it starts at 2. */
export const stepOf = (h: Hotspot): number => (h.open ? 2 : 5);

/** "Clean", or the last step done. */
export const stepText = (h: Hotspot, lang: Lang): string => {
  const hi = lang === "hi" ? 1 : 0;
  return h.open ? STEPS[stepOf(h) - 1][hi] : hi ? "साफ़" : "Clean";
};

/** What to call the spot. */
export const placeName = (h: Hotspot, lang: Lang): string => (lang === "hi" ? `रिपोर्ट ${h.id}` : `Report ${h.id}`);

/** Five short bars, filled up to the last step done. */
export const StepBar = ({ done }: { done: number }) => (
  <span className={done === 5 ? "track ok" : "track"} aria-hidden="true">{STEPS.map((s, i) => <i key={s[0]} className={i < done ? "y" : ""} />)}</span>
);
