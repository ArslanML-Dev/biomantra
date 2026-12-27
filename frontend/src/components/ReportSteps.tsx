// How far a report has come: photo sent, photo checked, assigned, fixed, proof photo.
import { dateTime, dayMonth } from "../air";
import type { Hotspot, Lang, ReportKind } from "../api";

export const KIND_NAMES: Record<ReportKind, [string, string]> = {
  waste: ["Dumped waste", "फेंका हुआ कचरा"], smoke: ["Burning waste or smoke", "जलता कचरा या धुआँ"], water: ["Bad water", "गंदा पानी"],
  drain: ["Blocked drain or standing water", "बंद नाली या जमा पानी"], tree: ["Trees cut or damaged", "पेड़ काटे या नुकसान पहुँचाया"],
};
export const kindName = (h: Hotspot, lang: Lang): string => KIND_NAMES[h.kind ?? "waste"][lang === "hi" ? 1 : 0];

export const STEPS: [string, string][] = [
  ["Photo sent", "फ़ोटो भेजी गई"], ["Photo checked", "फ़ोटो जाँची गई"], ["Assigned", "ज़िम्मेदारी दी गई"],
  ["Fixed", "ठीक किया गया"], ["Proof photo", "सबूत की फ़ोटो"],
];

/** Number of steps done, 1 to 5. A report is only listed after its photo was checked, so it starts at 2. */
export const stepOf = (h: Hotspot): number => (!h.open ? 5 : h.fixed_at ? 4 : h.assigned_to ? 3 : 2);

/** "Clean" (or "Solved" for anything but waste), or the last step done. */
export const stepText = (h: Hotspot, lang: Lang): string => {
  const hi = lang === "hi" ? 1 : 0;
  return h.open ? STEPS[stepOf(h) - 1][hi] : (h.kind ?? "waste") !== "waste" ? (hi ? "हल हुआ" : "Solved") : hi ? "साफ़" : "Clean";
};

/** What to call the spot. */
export const placeName = (h: Hotspot, lang: Lang): string => h.place || (lang === "hi" ? `रिपोर्ट ${h.id}` : `Report ${h.id}`);

/** One line for a step that is done: who and when. Empty if there is nothing to add. */
export function stepNote(h: Hotspot, step: number, lang: Lang): string {
  const hi = lang === "hi";
  const at = (iso: string | null) => (iso ? dateTime(iso, lang) : "");
  if (step === 1) return at(h.sent_at);
  if (step === 2) return at(h.created_at);
  if (step === 3) {
    if (!h.assigned_to) return hi ? "किसी स्वयंसेवक ने ठीक किया" : "A volunteer sorted it out";
    return h.due_at && h.open && !h.fixed_at
      ? (hi ? `${h.assigned_to}, ${dayMonth(h.due_at, lang)} तक` : `${h.assigned_to}, due by ${dayMonth(h.due_at, lang)}`)
      : h.assigned_to;
  }
  return at(step === 4 ? h.fixed_at : h.cleaned_at);
}

/** Five short bars, filled up to the last step done. */
export const StepBar = ({ done }: { done: number }) => (
  <span className={done === 5 ? "track ok" : "track"} aria-hidden="true">{STEPS.map((s, i) => <i key={s[0]} className={i < done ? "y" : ""} />)}</span>
);
