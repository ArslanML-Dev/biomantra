// Reads one sentence, in English, Hindi or Hinglish, and works out what the person wants. Plain rules on this device:
// no AI call, so the answer is instant and works while the server sleeps. Anything else goes to "Ask Bio Mantra".
import { KINDS, SLOTS, type Kind, type Who } from "./plan";

export type Wish = { kind: Kind; slot: number | null; minutes: number; who: Who; mask: boolean; tomorrow: boolean }; // slot null = "when should I?"
export type Asked = { type: "outing"; wish: Wish } | { type: "page"; to: string } | { type: "question"; text: string };

const WORDS: [Kind, RegExp][] = [
  ["run", /\b(run|running|jog\w*|daud\w*|sprint)\b|दौड़/],
  ["cycle", /\b(cycl\w*|bicycle|saikil|cycle)\b|साइकिल/],
  ["play", /\b(cricket|football|badminton|basketball|volleyball|kabaddi|tennis|hockey|play\w*|game|match|practice|khel\w*)\b|खेल|क्रिकेट|फुटबॉल/],
  ["sit", /\b(sit\w*|picnic|chai|lunch|eat outside|study outside|class outside|baith\w*)\b|बैठ|पिकनिक/],
  ["walk", /\b(walk\w*|stroll|sair|tahal\w*|ghoom\w*|ghum\w*|go out|step out|bahar|outside)\b|सैर|टहल|घूम|बाहर/],
];
const HELP = /can'?t breathe|cannot breathe|breathless|trouble breathing|asthma attack|ambulance|emergency|\bsaans\b|साँस|सांस|एम्बुलेंस/;
const HEAT = /\b(heat ?stroke|sun ?stroke|heat exhaustion|loo lag\w*|lu lag\w*)\b|लू लग/;
const WATER = /\b(water|tap|pipe|pani|paani|nal)\b|पानी|नल/;
const ILL = /\b(ill|sick|vomit\w*|diarrh\w*|loose motions?|ulti|dast|boil\w*)\b|उल्टी|दस्त|उबाल/;
const BAD_WATER = /\b(sewage|sewer|gutter)\b|सीवर|गटर/, BAD = /\b(dirty|bad|brown|yellow|black|muddy|smell\w*|stink\w*|leak\w*|burst|broken|ganda|gandaa|gande|badbu\w*|unsafe|contaminated)\b|गंदा|गंदे|बदबू|टूट|रिस/;
const DRAIN = /\b(water ?logg\w*|drain\w*|naali|nali|naala|standing water|stagnant)\b|नाली|नाला|जलभराव|जमा पानी/;
const TREE = /\b(tree|trees|ped)\b.*\b(cut\w*|fell\w*|chop\w*|kaat\w*|kat\w*)\b|\b(cut\w*|fell\w*|chop\w*)\b.*\b(tree|trees)\b|पेड़.*(काट|कट)/;
const FLOOD = /\b(flood\w*|baadh|badh)\b|बाढ़/, BOLT = /\b(lightning|struck|bijli gir\w*)\b|बिजली गिर/;
const WEATHER = /\b(rain|raining|barish|baarish|storm\w*|thunder\w*|aandhi|toofan|weather|mausam)\b|बारिश|तूफ़ान|आँधी|मौसम/;
const ROOF = /\b(solar|rain ?water|roof\w*|chhat|surya ghar)\b|सोलर|छत|सूर्य घर/;
const SMOKE = /\b(smoke|burn\w*|dhua\w*|jal raha|jala\w*)\b|धुआ|धुएँ|जल रह/;
const WASTE = /\b(garbage|trash|litter|waste|dump\w*|kachr\w*|kooda|kuda)\b|कचर|कूड़/;
const NEAR: [string, RegExp][] = [
  ["hospital", /\b(hospital|doctor|clinic|aspatal|haspatal)\b|अस्पताल|डॉक्टर/],
  ["chemist", /\b(chemist|pharmacy|medical store|medicine|dawa\w*|buy .*mask)\b|दवा|केमिस्ट/],
  ["park", /\b(park|garden)\b|पार्क|बगीच/],
  ["indoor", /\b(gym|indoor\w*|library|sports centre)\b|जिम|पुस्तकालय/],
];

const clean = (s: string) => s.replace(/\b(at|by|in|on|around|tomorrow|today|now|please|kal|aaj)\b.*$/, "").replace(/[?.!,]+$/, "").trim();

/** "to Pari Chowk", "from the hostel to City Park", "Pari Chowk jaana hai": the two ends of a trip. */
function trip(text: string): { from?: string; to: string } | null {
  const hindi = text.match(/^(?:(.+?)\s+(?:se|से)\s+)?(.+?)\s+(?:jaana|jana|जाना)\b/) ?? text.match(/^(?:(.+?)\s+से\s+)?(.+?)\s+जाना/);
  if (hindi && !WORDS.some(([, r]) => r.test(hindi[2])) && !/^\W*(mujhe|मुझे|kab|कब)\W*$/.test(hindi[2]))
    return { from: hindi[1]?.replace(/^(mujhe|मुझे)\s+/, ""), to: hindi[2].replace(/^(mujhe|मुझे)\s+/, "") };
  const english = text.match(/(?:\bfrom (.+?) )?\bto (?:the )?([a-z\u0900-\u097f].+)$/);
  if (!english) return null;
  const to = clean(english[2]);
  if (to.length < 3 || WORDS.some(([, r]) => r.test(to)) || /^(go|be|get|buy|see|do|avoid|breathe|take|wear)\b/.test(to)) return null;
  return { from: english[1] && clean(english[1]), to };
}

/** The half hour of the day someone means, or null if they gave no time. */
function slotIn(text: string, kind: Kind): number | null {
  const early = /\b(morning|subah|savere|am)\b|सुबह/.test(text), late = /\b(evening|shaam|sham|night|raat|tonight|afternoon|dopahar|pm)\b|शाम|रात|दोपहर/.test(text);
  const m = text.match(/(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/) ?? text.match(/(?:\bat|\baround|\bby|@)\s*(\d{1,2})(?:[:.](\d{2}))?/) ?? text.match(/(\d{1,2})(?:[:.](\d{2}))?\s*(?:baje|बजे|o'?clock)/);
  if (m && Number(m[1]) <= 24) {
    let h = Number(m[1]) % 24;
    const half = Number(m[2] ?? 0) >= 30 ? 1 : 0;
    if (m[3] === "pm" || (m[3] !== "am" && h < 12 && !early && (late || h < 6 || (h < 8 && kind !== "walk" && kind !== "run")))) h = (h % 12) + 12;
    else if (m[3] === "am" && h === 12) h = 0;
    return (h * 2 + half) % SLOTS;
  }
  if (/\b(now|right now|abhi)\b|अभी/.test(text)) return -1;
  if (/afternoon|dopahar|दोपहर/.test(text)) return 28;
  if (/evening|shaam|\bsham\b|शाम/.test(text)) return 36;
  if (/night|raat|रात/.test(text)) return 42;
  return early ? 14 : null;
}

/** How long, in minutes, rounded to half hours between 30 minutes and 3 hours. */
function minutesIn(text: string): number | null {
  const m = text.match(/(\d+(?:\.\d+)?)\s*(hours?|hrs?|h\b|ghante|ghanta|घंटे|घंटा|min\w*|मिनट)/);
  const n = m ? Number(m[1]) * (/^(min|मिनट)/.test(m[2]) ? 1 : 60) : /half an hour|aadha ghanta|आधा घंटा/.test(text) ? 30 : /\b(an|one|ek) (hour|ghanta)\b|एक घंटा/.test(text) ? 60 : 0;
  return n ? Math.max(30, Math.min(180, Math.round(n / 30) * 30)) : null;
}

export function understand(said: string): Asked {
  const text = said.trim().toLowerCase().replace(/\s+/g, " ");
  if (HEAT.test(text)) return { type: "page", to: "/help?what=heat" };
  if (WATER.test(text) && ILL.test(text)) return { type: "page", to: "/help?what=water" };
  if (BOLT.test(text)) return { type: "page", to: "/help?what=storm" };
  if (FLOOD.test(text)) return { type: "page", to: "/help?what=flood" };
  if (HELP.test(text)) return { type: "page", to: "/help" };
  const isQuestion = /^(why|what|how|who|is|are|does|do|kyun|kyon|kya|क्यों|क्या|कैसे)\b|^(क्यों|क्या|कैसे)/.test(text);
  if (ROOF.test(text) && !BAD.test(text) && !/^(why|who|kyun|kyon|क्यों)\b/.test(text)) return { type: "page", to: "/roof" };
  const report = TREE.test(text) ? "tree" : DRAIN.test(text) ? "drain" : BAD_WATER.test(text) || (WATER.test(text) && BAD.test(text)) ? "water" : SMOKE.test(text) ? "smoke" : WASTE.test(text) ? "waste" : null;
  if (report && !isQuestion) return { type: "page", to: `/act?kind=${report}&say=${encodeURIComponent(said.trim().slice(0, 60))}` };
  const kind = WORDS.find(([, r]) => r.test(text))?.[0];
  if (!kind && WEATHER.test(text) && !/^(why|how|who|kyun|kyon|क्यों)/.test(text)) return { type: "page", to: "/week" };
  const way = isQuestion ? null : trip(text);
  if (way) return { type: "page", to: `/go?${new URLSearchParams({ ...(way.from ? { from: way.from } : {}), to: way.to })}` };
  const near = NEAR.find(([, r]) => r.test(text))?.[0];
  if (near && !kind) return { type: "page", to: `/near?what=${near}` };
  const length = minutesIn(text);
  const slot = slotIn(length ? text.replace(/(\d+(?:\.\d+)?)\s*(hours?|hrs?|h\b|ghante|ghanta|घंटे|घंटा|min\w*|मिनट)/, "") : text, kind ?? "walk");
  if (!kind && slot === null) return { type: "question", text: said.trim() };
  const of = kind ?? "walk";
  return { type: "outing", wish: {
    kind: of, slot, minutes: length ?? KINDS[of].minutes, mask: /\b(mask|n95)\b|मास्क/.test(text),
    who: /\b(kids?|child\w*|son|daughter|bachch\w*|bacch\w*|bache)\b|बच्च/.test(text) ? "child" : "adult", tomorrow: /\b(tomorrow|kal)\b|कल/.test(text) } };
}
