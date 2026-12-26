// Says under each field what is wrong with it, in the page's language, instead of the browser's own bubble.
import { useState, type FormEvent } from "react";
import type { Lang } from "../api";

type Field = HTMLInputElement | HTMLSelectElement;

/** What to tell the person about one field, or "" when it is fine. */
function problem(f: Field, hi: boolean): string {
  const v = f.validity;
  if (v.valid) return "";
  if (v.valueMissing) return f.tagName === "SELECT" ? (hi ? "एक चुनें।" : "Choose one.") : hi ? "यह भरना ज़रूरी है।" : "This can't be empty.";
  if (v.tooShort) return hi ? `कम से कम ${(f as HTMLInputElement).minLength} अक्षर लिखें।` : `Use at least ${(f as HTMLInputElement).minLength} characters. You have ${f.value.length}.`;
  if (v.patternMismatch) return hi ? "केवल अंग्रेज़ी अक्षर, अंक, बिंदु और _।" : "Use only letters, numbers, dots and _, starting with a letter or number.";
  return f.validationMessage;
}

export function useFieldErrors(lang: Lang) {
  const hi = lang === "hi";
  const [errors, setErrors] = useState<Record<string, string>>({});
  const fields = (form: HTMLFormElement) => [...form.elements].filter((f): f is Field => /^(INPUT|SELECT)$/.test(f.tagName) && !!(f as Field).name && !f.closest("[hidden]")); // a later step is checked when it is shown
  /** True when everything is fine; otherwise shows every problem and goes to the first. */
  const check = (form: HTMLFormElement): boolean => {
    const found = Object.fromEntries(fields(form).map((f) => [f.name, problem(f, hi)]).filter(([, text]) => text));
    setErrors(found);
    fields(form).find((f) => found[f.name])?.focus();
    return !Object.keys(found).length;
  };
  /** Once a problem is shown it is checked again with every key, so it goes away as soon as it is fixed. */
  const onInput = (e: FormEvent<HTMLFormElement>) => {
    const f = e.target as Field;
    if (errors[f.name] !== undefined) setErrors((old) => ({ ...old, [f.name]: problem(f, hi) }));
  };
  const mark = (name: string) => ({ "aria-invalid": !!errors[name], "aria-describedby": errors[name] ? `${name}-problem` : undefined });
  const note = (name: string) => errors[name] ? <span className="fielderror" id={`${name}-problem`} role="alert">{errors[name]}</span> : null;
  return { check, onInput, mark, note, clear: () => setErrors({}) };
}
