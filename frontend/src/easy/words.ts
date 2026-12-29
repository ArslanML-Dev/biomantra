// Everything the picture view says, in English and Hindi. The Hindi lines are recorded: after changing one, record it again (scripts/voice/README.md).
import { STEPS, type HelpKind } from "../firstaid";

export type Words = [string, string]; // English, Hindi

export const LINES = {
  hello: ["Hello! This is Bio Mantra. Tap a picture and I will tell you about it.", "नमस्ते! यह बायो मंत्र है। किसी भी तस्वीर को छुइए, मैं बोलकर बताऊँगी।"],
  air1: ["The air is fine right now. You can go out.", "अभी हवा ठीक है। आप बाहर जा सकते हैं।"],
  air2: ["The air is a little dusty right now. Take rests during heavy work.", "अभी हवा में थोड़ी धूल है। भारी काम के बीच आराम कीजिए।"],
  air3: ["The air is bad right now. Wear a good mask outside, and keep it short.", "अभी हवा ख़राब है। बाहर अच्छा मास्क पहनिए, और कम देर रहिए।"],
  air4: ["The air is very bad right now. Keep children and older people inside. If you must go out, wear an N95 mask.", "अभी हवा बहुत ख़राब है। बच्चों और बुज़ुर्गों को घर के अंदर रखिए। बाहर जाना ही पड़े, तो एन नाइंटी फ़ाइव मास्क पहनिए।"],
  noair: ["I can't get the air right now. Check your internet.", "अभी हवा का हाल नहीं मिल रहा। अपना इंटरनेट देखिए।"],
  best0: ["The best time to go out is in the morning.", "बाहर जाने का सबसे अच्छा समय सुबह है।"],
  best1: ["The best time to go out is around midday.", "बाहर जाने का सबसे अच्छा समय दोपहर है।"],
  best2: ["The best time to go out is later in the afternoon.", "बाहर जाने का सबसे अच्छा समय दिन ढलने पर है।"],
  best3: ["The best time to go out is in the evening.", "बाहर जाने का सबसे अच्छा समय शाम है।"],
  here: ["This is the air where you are.", "यह हवा आपकी अपनी जगह की है।"],
  noplace: ["Tap the pin again and allow your location.", "जगह वाला निशान फिर से छुइए, और जगह देखने की इजाज़त दीजिए।"],

  report: ["What is wrong near you? Tap its picture.", "आपके आसपास क्या ख़राब है? उसकी तस्वीर छुइए।"],
  smoke: ["Something is burning. Stand far away, and take one photo.", "कुछ जल रहा है। दूर खड़े होकर एक फ़ोटो लीजिए।"],
  waste: ["Garbage is lying here. Take one photo of it.", "यहाँ कचरा पड़ा है। उसकी एक फ़ोटो लीजिए।"],
  water: ["The water is dirty. Don't drink it. Take one photo of it.", "पानी गंदा है। इसे मत पीजिए। उसकी एक फ़ोटो लीजिए।"],
  drain: ["The drain is blocked. Don't step into the water. Take one photo.", "नाली बंद है। पानी में मत उतरिए। एक फ़ोटो लीजिए।"],
  tree: ["Trees are being cut. Don't quarrel with anyone. Take one photo from far away.", "पेड़ कट रहे हैं। किसी से झगड़ा मत कीजिए। दूर से एक फ़ोटो लीजिए।"],

  good: ["What good thing have you done? Tap its picture.", "आपने कौन सा अच्छा काम किया? उसकी तस्वीर छुइए।"],
  sapling: ["You planted a sapling. Wonderful! Take a photo of it.", "आपने पौधा लगाया। बहुत बढ़िया! उसकी एक फ़ोटो लीजिए।"],
  segregated_bin: ["You kept wet and dry waste apart. Wonderful! Take a photo of it.", "आपने गीला और सूखा कचरा अलग रखा। बहुत बढ़िया! उसकी एक फ़ोटो लीजिए।"],
  cleanup: ["Clean a dirty place. First take a photo before you clean.", "कोई गंदी जगह साफ़ कीजिए। पहले, सफ़ाई से पहले की फ़ोटो लीजिए।"],
  cleaned: ["Now clean the place. When it is done, take a photo from the same spot.", "अब जगह साफ़ कीजिए। काम हो जाए, तो उसी जगह से एक और फ़ोटो लीजिए।"],

  sign: ["Choose a picture for yourself. This is your sign. You don't have to write anything.", "अपने लिए एक निशान चुनिए। यही आपकी पहचान है। कुछ लिखना नहीं है।"],
  signed: ["Good. This is your sign now.", "बढ़िया। अब यह आपका निशान है।"],
  sending: ["Your photo is on its way. Please wait a little.", "आपकी फ़ोटो जा रही है। थोड़ा रुकिए।"],
  approved: ["Well done! Your work is counted. A new leaf has grown on our tree.", "शाबाश! आपका काम गिना गया। हमारे पेड़ पर एक नया पत्ता आया है।"],
  needs_review: ["Thank you! Your photo has reached us. Now a person will look at it.", "धन्यवाद! आपकी फ़ोटो पहुँच गई। अब एक इंसान इसे देखेगा।"],
  rejected: ["The photo is not clear. Go a little closer and take it again.", "फ़ोटो में बात साफ़ नहीं दिख रही। थोड़ा पास जाकर फिर से लीजिए।"],
  far: ["This photo was not taken in India. For now we only count places in India.", "यह फ़ोटो भारत के बाहर की है। अभी हम सिर्फ़ भारत की जगहें गिनते हैं।"],
  again: ["This photo was sent before. Take a new one.", "यह फ़ोटो पहले भेजी जा चुकी है। नई फ़ोटो लीजिए।"],
  failed: ["The photo did not go. Your photo is safe here. Tap the arrow to send it again.", "फ़ोटो नहीं जा पाई। फ़ोटो यहीं रखी है। तीर को छूकर फिर भेजिए।"],
  allow: ["The phone will ask you a question. Allow it to see your place, then tap the arrow.", "फ़ोन आपसे पूछेगा। उसे आपकी जगह देखने की इजाज़त दीजिए, फिर तीर को छुइए।"],

  change: ["See what happens when one person does a good thing, and what happens when many do.", "देखिए, जब एक इंसान अच्छा काम करता है तो क्या होता है, और जब बहुत लोग करते हैं तो क्या।"],
  straw0: ["One farmer mixes one tonne of straw into the soil and does not burn it. 3 kilos of smoke dust stay out of the air. The straw holds 25 kilos of potash, and it goes back to the field.", "एक किसान एक टन पराली मिट्टी में मिलाता है, जलाता नहीं। तीन किलो धुएँ की धूल हवा में नहीं जाती। और पराली का पच्चीस किलो पोटाश खेत को वापस मिलता है।"],
  straw1: ["Ten farmers: 30 kilos less smoke dust, and 250 kilos of potash for their fields.", "दस किसान मिल जाएँ, तो तीस किलो धूल कम, और खेतों को ढाई सौ किलो पोटाश।"],
  straw2: ["A hundred farmers: 300 kilos less smoke dust, and 2,500 kilos of potash for their fields.", "सौ किसान मिल जाएँ, तो तीन सौ किलो धूल कम, और खेतों को ढाई हज़ार किलो पोटाश।"],
  straw3: ["A thousand farmers: 3 tonnes less smoke dust, and 25 tonnes of potash for their fields.", "हज़ार किसान मिल जाएँ, तो तीन टन धूल कम, और खेतों को पच्चीस टन पोटाश।"],
  rain0: ["One home collects the rain from its roof. One good shower fills 400 litres, and less water runs into the lane.", "एक घर अपनी छत का बारिश का पानी जमा करता है। एक अच्छी बारिश में चार सौ लीटर पानी मिलता है, और गली में पानी कम भरता है।"],
  rain1: ["Ten homes: 4,000 litres from one shower.", "दस घर मिल जाएँ, तो एक ही बारिश में चार हज़ार लीटर पानी।"],
  rain2: ["A hundred homes: 40,000 litres from one shower.", "सौ घर मिल जाएँ, तो एक ही बारिश में चालीस हज़ार लीटर पानी।"],
  rain3: ["A thousand homes: 400,000 litres from one shower.", "हज़ार घर मिल जाएँ, तो एक ही बारिश में चार लाख लीटर पानी।"],
  shade0: ["One person plants one tree. When it is big, the ground in its shade can be 11 to 25 degrees cooler than ground in the sun.", "एक इंसान एक पेड़ लगाता है। बड़ा होने पर उसकी छाँव की ज़मीन, धूप वाली ज़मीन से ग्यारह से पच्चीस डिग्री तक ठंडी रह सकती है।"],
  shade1: ["Ten people, ten trees. One day the whole lane can walk in the shade.", "दस लोग, दस पेड़। एक दिन पूरी गली छाँव में चल सकेगी।"],
  shade2: ["A hundred people, a hundred trees. Shade for people and animals, and a home for birds.", "सौ लोग, सौ पेड़। लोगों और जानवरों को छाँव, और चिड़ियों को घर।"],
  shade3: ["A thousand people, a thousand trees. That is a small forest, and it began with one person.", "हज़ार लोग, हज़ार पेड़। यह एक छोटा जंगल है, और इसकी शुरुआत एक इंसान से हुई।"],
  begin: ["It begins with you. Tap the green picture.", "शुरुआत आपसे होती है। हरी तस्वीर को छुइए।"],

  ours: ["This is everyone's tree. Each leaf is one good thing somebody did.", "यह हम सबका पेड़ है। हर पत्ता किसी का किया हुआ एक अच्छा काम है।"],
  bare: ["This is everyone's tree. It has no leaves yet. The first leaf can be yours.", "यह हम सबका पेड़ है। अभी इस पर पत्ते नहीं हैं। पहला पत्ता आपका हो सकता है।"],

  sky: ["This is the weather of the coming days. Tap a day.", "यह आने वाले दिनों का मौसम है। किसी दिन को छुइए।"],
  day0: ["Today.", "आज।"], day1: ["Tomorrow.", "कल।"], day2: ["The day after tomorrow.", "परसों।"], day3: ["In three days.", "तीन दिन बाद।"], day4: ["In four days.", "चार दिन बाद।"],
  w_sun: ["Sunshine.", "धूप रहेगी।"], w_cloud: ["Clouds.", "बादल रहेंगे।"], w_fog: ["Fog. Go slowly on the road.", "कोहरा रहेगा। सड़क पर धीरे चलिए।"],
  w_drizzle: ["A little rain.", "हल्की बारिश होगी।"], w_wet: ["Rain. Cover your crop and your things.", "बारिश होगी। फ़सल और सामान ढककर रखिए।"],
  w_rain: ["Heavy rain. Low roads can flood. Never cross moving water.", "बहुत बारिश होगी। निचली सड़कों पर पानी भर सकता है। बहता पानी कभी पार मत कीजिए।"],
  w_storm: ["Thunder and lightning. When you hear thunder, leave the field and go inside a proper building. Don't stand under a tree.", "बिजली और गरज होगी। गरज सुनते ही खेत छोड़कर पक्के मकान में जाइए। पेड़ के नीचे मत रुकिए।"],
  w_heat: ["Dangerous heat. Rest in the shade from 12 to 3, and keep drinking water.", "ख़तरनाक गर्मी होगी। बारह से तीन बजे तक छाँव में रहिए, और पानी पीते रहिए।"],
  w_wind: ["Very strong wind. Tie down loose things.", "बहुत तेज़ हवा चलेगी। खुला सामान बाँध दीजिए।"],
  w_cold: ["A very cold night. Keep children and older people warm. Never burn coal in a closed room.", "रात में कड़ी ठंड होगी। बच्चों और बुज़ुर्गों को गर्म रखिए। बंद कमरे में अँगीठी कभी मत जलाइए।"],
  nosky: ["I can't get the weather right now. Check your internet.", "अभी मौसम का हाल नहीं मिल रहा। अपना इंटरनेट देखिए।"],

  help: ["What has happened? Tap its picture. To call for help, tap the red phone.", "क्या हुआ है? उसकी तस्वीर छुइए। मदद बुलाने के लिए लाल फ़ोन छुइए।"],
  speak: ["Speak now.", "अब बोलिए।"],
  unheard: ["I did not understand. Speak again, or tap a picture.", "मैं समझ नहीं पाई। फिर से बोलिए, या तस्वीर छुइए।"],
} satisfies Record<string, Words>;

export type LineKey = keyof typeof LINES;
/** A line of the picture view, or the warning ("help-heat-0") and steps ("help-heat-1"...) of the first aid. */
export type Key = LineKey | `help-${HelpKind}-${number}`;

export function wordsOf(key: Key): Words {
  if (key in LINES) return LINES[key as LineKey];
  const [, kind, n] = key.split("-") as [string, HelpKind, string];
  return Number(n) === 0 ? STEPS[kind].now : STEPS[kind].steps[Number(n) - 1];
}

/** Every key there is, for recording. */
export const allKeys = (): Key[] => [...Object.keys(LINES) as LineKey[],
  ...(Object.keys(STEPS) as HelpKind[]).flatMap((k) => [k, ...STEPS[k].steps].map((_, n): Key => `help-${k}-${n}`))];

/** Short names under the pictures, for those who do read. */
export const NAMES = {
  report: ["Report a problem", "समस्या बताएँ"], good: ["Do a good deed", "अच्छा काम करें"], change: ["If we all do it", "अगर सब करें"], sky: ["Weather", "मौसम"], ours: ["Our tree", "हमारा पेड़"], help: ["Help", "मदद"],
  smoke: ["Fire, smoke", "आग, धुआँ"], waste: ["Garbage", "कचरा"], water: ["Dirty water", "गंदा पानी"], drain: ["Blocked drain", "बंद नाली"], tree: ["Tree cutting", "पेड़ कटाई"],
  sapling: ["Plant a sapling", "पौधा लगाएँ"], cleanup: ["Clean a spot", "जगह साफ़ करें"], segregated_bin: ["Sorted waste", "अलग किया कचरा"],
  mango: ["Mango", "आम"], kite: ["Kite", "पतंग"], fish: ["Fish", "मछली"], butterfly: ["Butterfly", "तितली"], pot: ["Pot", "मटका"], marigold: ["Marigold", "गेंदा"],
  straw: ["Straw", "पराली"], rain: ["Rain", "बारिश"], shade: ["Shade", "छाँव"],
} satisfies Record<string, Words>;

/** The air in a few words, by tier. */
export const AIR: Words[] = [["The air is fine", "हवा ठीक है"], ["A little dusty", "थोड़ी धूल है"], ["Bad air", "हवा ख़राब है"], ["Very bad air", "हवा बहुत ख़राब है"]];
