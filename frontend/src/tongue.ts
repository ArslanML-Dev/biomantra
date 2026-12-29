// Ten more Indian languages. The pages are written in English and Hindi; for the others this file swaps the English
// words on the page for the ones the server has translated and kept (backend/app/languages.py). Anything without a
// translation simply stays in English.
import { useSyncExternalStore } from "react";
import type { Lang } from "./api";

export const TONGUES = [["bn", "বাংলা"], ["mr", "मराठी"], ["te", "తెలుగు"], ["ta", "தமிழ்"], ["gu", "ગુજરાતી"], ["ur", "اردو"], ["kn", "ಕನ್ನಡ"], ["or", "ଓଡ଼ିଆ"], ["ml", "മലയാളം"], ["pa", "ਪੰਜਾਬੀ"]] as const;
export type Tongue = (typeof TONGUES)[number][0];

const KEY = "tongue", watchers = new Set<() => void>();
const known = (code: string | null): Tongue | null => TONGUES.find(([id]) => id === code)?.[0] ?? null;
let chosen: Tongue | null = known(localStorage.getItem(KEY));

/** The extra language someone reads in, or null for English and Hindi. */
export const tongue = (): Tongue | null => chosen;
export function setTongue(next: string | null): void {
  chosen = known(next);
  if (chosen) localStorage.setItem(KEY, chosen); else localStorage.removeItem(KEY);
  watchers.forEach((tell) => tell());
}
const watch = (tell: () => void) => { watchers.add(tell); return () => { watchers.delete(tell); }; };
export const useTongue = (): Tongue | null => useSyncExternalStore(watch, tongue);

/** The language to speak, listen and answer in: the extra one if chosen, else the page's own. */
export const spoken = (lang: Lang): Lang | Tongue => chosen ?? lang;
/** For dates and voices, with ordinary digits. */
export const localeOf = (lang: Lang): string => (chosen ? `${chosen}-IN-u-nu-latn` : lang === "hi" ? "hi-IN" : "en-IN");
export const voiceTag = (lang: Lang): string => `${spoken(lang)}-IN`;

// ---------- looking words up ----------
type Pattern = { find: RegExp; order: number[]; put: string; weak: boolean };
let words = new Map<string, string>(), patterns: Pattern[] = [];
const GAP = /\{(\d+)\}/g, LATIN = /[A-Za-z]{2}/;
const flat = (s: string) => s.replace(/\s+/g, " ").trim().toLowerCase();

/** Make the lookup from { "Call {0}": "…{0}…" }. The longest sentences are tried first. */
export function learn(list: Record<string, string>): void {
  words = new Map(Object.entries(list).map(([en, text]) => [flat(en), text]));
  patterns = Object.entries(list).filter(([en]) => en.includes("{0}"))
    .sort(([a], [b]) => b.replace(GAP, "").length - a.replace(GAP, "").length)
    .map(([en, put]) => {
      const fixed = en.replace(GAP, "").replace(/[^A-Za-z]/g, "");
      const find = en.split(GAP).map((part, i) => (i % 2 ? "((?:(?![.?!] ).)*?)" : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))).join("");
      return { find: new RegExp(`^${find}$`, "i"), order: [...en.matchAll(GAP)].map((m) => Number(m[1])), put, weak: fixed.length < 7 };
    });
}

/** One sentence in the chosen language, or undefined when there is no translation. */
function sentence(text: string): string | undefined {
  const same = words.get(flat(text));
  if (same) return same;
  for (const p of patterns) {
    const hit = text.replace(/\s+/g, " ").match(p.find);
    if (!hit) continue;
    const gaps = hit.slice(1).map((g) => (LATIN.test(g) ? translate(g) : g));
    // "{0} at {1}" would fit almost anything, so its gaps must be words we know, or numbers and times.
    if (p.weak && gaps.some((g, i) => LATIN.test(hit[i + 1]) && g === hit[i + 1] && !/^\W*\d[\d:.\s]*(am|pm)?\W*$/i.test(g))) continue;
    return p.put.replace(GAP, (_, n) => gaps[p.order.indexOf(Number(n))] ?? "");
  }
  return undefined;
}

/** Text in the chosen language, sentence by sentence. What is not known stays as it was. */
export function translate(text: string): string {
  if (!chosen || !words.size || !LATIN.test(text)) return text;
  const [, before, core, after] = text.match(/^(\s*)([\s\S]*?)(\s*)$/)!;
  return before + (sentence(core) ?? core.split(/(?<=[.?!])\s+/).map((s) => sentence(s) ?? s).join(" ")) + after;
}

// ---------- the page ----------
const ATTRIBUTES = ["aria-label", "placeholder", "title", "alt"];
const LEAVE = "script, style, textarea, [contenteditable], [translate=no]";

/** Swap the words on the page, and in everything React adds or changes later. Returns a function that puts English back. */
function swapPage(): () => void {
  const texts = new Map<Text, [english: string, ours: string]>(), labels = new Map<Element, Map<string, [string, string]>>();
  const text = (node: Text) => {
    const now = node.nodeValue ?? "";
    if (texts.get(node)?.[1] === now || !LATIN.test(now) || node.parentElement?.closest(LEAVE)) return;
    const ours = translate(now);
    if (ours === now) { texts.delete(node); return; }
    texts.set(node, [now, ours]);
    node.nodeValue = ours;
  };
  const label = (el: Element) => ATTRIBUTES.forEach((name) => {
    const now = el.getAttribute(name);
    if (!now || labels.get(el)?.get(name)?.[1] === now || !LATIN.test(now) || el.closest("[translate=no]")) return;
    const ours = translate(now);
    if (ours === now) return;
    if (!labels.has(el)) labels.set(el, new Map());
    labels.get(el)!.set(name, [now, ours]);
    el.setAttribute(name, ours);
  });
  const all = (root: Node) => {
    if (root instanceof Text) { text(root); return; }
    if (!(root instanceof Element)) return;
    label(root);
    const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n instanceof Text) text(n); else label(n as Element);
  };
  const eye = new MutationObserver((changes) => {
    for (const c of changes) {
      if (c.type === "characterData") text(c.target as Text);
      else if (c.type === "attributes") label(c.target as Element);
      else c.addedNodes.forEach(all);
    }
    if (texts.size > 3000) for (const node of texts.keys()) if (!node.isConnected) texts.delete(node);
  });
  all(document.body);
  eye.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES });
  return () => {
    eye.disconnect();
    texts.forEach(([english, ours], node) => { if (node.nodeValue === ours) node.nodeValue = english; });
    labels.forEach((kept, el) => kept.forEach(([english, ours], name) => { if (el.getAttribute(name) === ours) el.setAttribute(name, english); }));
  };
}

type Answer = { ready: boolean; working: boolean; words: Record<string, string> };

/** Show the site in an extra language: this device's copy at once, then the server's. Returns a function that stops it. */
export function showIn(lang: Tongue, get: () => Promise<Answer>, onState: (state: "ready" | "working" | "failed") => void): () => void {
  let live = true, back = () => {}, timer = 0, asked = 0;
  const use = (list: Record<string, string>) => { back(); learn(list); back = swapPage(); };
  const key = `words:${lang}`;
  try { const kept = JSON.parse(localStorage.getItem(key) ?? "null") as Record<string, string> | null; if (kept) use(kept); } catch { /* an unreadable copy is replaced below */ }
  const ask = () => get().then((a) => {
    if (!live) return;
    if (Object.keys(a.words).length) {
      use(a.words);
      try { localStorage.setItem(key, JSON.stringify(a.words)); } catch { /* storage full: it is asked for next time */ }
    }
    onState(a.ready ? "ready" : a.working ? "working" : "failed");
    if (a.working && ++asked < 40) timer = window.setTimeout(ask, 15_000);
  }).catch(() => { if (live && !words.size) onState("failed"); });
  void ask();
  return () => { live = false; clearTimeout(timer); back(); words = new Map(); patterns = []; };
}
