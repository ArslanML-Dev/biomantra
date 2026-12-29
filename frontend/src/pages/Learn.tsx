// Experts, in plain words: what scientists and official reports say, what it means, and what one person can do.
// Every card keeps the link to its source. The box at the top does the same for any hard line someone pastes.
import { useState, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { api, type Lang, type Plain } from "../api";
import Listen from "../components/Listen";
import Sky from "../components/Sky";
import { ArrowIcon } from "../icons";
import { useNow } from "../now";
import { placeLabel } from "../places";

type Words = [string, string]; // English, Hindi
type Card = { photo: string; who: string; link: string; says: Words; means: Words; act: Words[]; to: string; go: Words };
const CARDS: Card[] = [
  { photo: "breath", who: "World Health Organization, 2021", link: "https://www.who.int/teams/environment-climate-change-and-health/air-quality-and-health/health-impacts/types-of-pollutants",
    says: ["PM2.5 should stay under 15 µg/m³ on average over 24 hours. It goes deep into the lungs and enters the bloodstream.", "PM2.5 का 24 घंटे का औसत 15 µg/m³ से कम रहना चाहिए। यह फेफड़ों में गहराई तक जाता है और ख़ून में पहुँच जाता है।"],
    means: ["Some dust is too fine to see. It passes from your lungs into your blood, and over years it can harm the heart, the brain and the lungs.", "कुछ धूल इतनी बारीक होती है कि दिखती नहीं। वह फेफड़ों से ख़ून में चली जाती है, और सालों में दिल, दिमाग़ और फेफड़ों को नुक़सान कर सकती है।"],
    act: [["Do outdoor work in the cleanest hours.", "बाहर का काम सबसे साफ़ घंटों में करें।"], ["On bad days wear an N95 that fits.", "ख़राब दिनों में ठीक से लगा N95 पहनें।"]], to: "/", go: ["See the cleanest hours", "सबसे साफ़ घंटे देखें"] },
  { photo: "heat", who: "India Meteorological Department", link: "https://mausam.imd.gov.in/pdfs/heatcolduser/FAQ_heat_wave.pdf",
    says: ["A heat wave is declared on the plains when the day reaches 40°C and is at least 4.5°C above normal, or at 45°C in any case.", "मैदानों में लू तब मानी जाती है जब दिन 40°C तक पहुँचे और सामान्य से कम से कम 4.5°C ज़्यादा हो, या फिर 45°C हो जाए।"],
    means: ["It is not only hot, it is much hotter than your body is used to at that time of year. That is when people fall ill.", "यह सिर्फ़ गर्मी नहीं है। यह उस मौसम में आपके शरीर की आदत से कहीं ज़्यादा गर्मी है। तभी लोग बीमार पड़ते हैं।"],
    act: [["Stay out of the sun from 12 to 3.", "12 से 3 बजे तक धूप से बचें।"], ["Drink water often, even when you are not thirsty. ORS, lassi and lemon water help too.", "प्यास न हो तब भी बार-बार पानी पिएँ। ORS, लस्सी और नींबू पानी भी अच्छे हैं।"]], to: "/week", go: ["See the next 7 days", "अगले 7 दिन देखें"] },
  { photo: "straw", who: "Ministry of Agriculture, 2023-24", link: "https://gobardhan.sbm.gov.in/assets/guidelines/Crop_Residue_Management_Guidelines_2023-24.pdf",
    says: ["Burning one tonne of paddy straw releases 3 kg of particulate matter. The same straw holds about 25 kg of potash.", "एक टन पराली जलाने से 3 किलो महीन कण निकलते हैं। उसी पराली में लगभग 25 किलो पोटाश होता है।"],
    means: ["When straw burns, the smoke goes to everyone and the food of your own field goes with it.", "पराली जलती है तो धुआँ सबके पास जाता है, और आपके अपने खेत की ख़ुराक भी उसी के साथ चली जाती है।"],
    act: [["Mix the straw into the soil, or give it to someone who uses it.", "पराली को मिट्टी में मिलाएँ, या उसे दें जिसके काम आए।"]], to: "/easy?see=change&pick=straw", go: ["See it for 1, 10 and 1,000 farmers", "1, 10 और 1,000 किसानों के लिए देखें"] },
  { photo: "roof", who: "Central Ground Water Board, 2025", link: "https://pib.gov.in/PressReleasePage.aspx?PRID=2206073",
    says: ["Groundwater extraction is 60.63% of the extractable resource. 10.80% of assessment units are over-exploited.", "भूजल का दोहन, निकाले जा सकने वाले पानी का 60.63% है। 10.80% इकाइयाँ अति-दोहित हैं।"],
    means: ["Out of every 100 litres India can safely take from the ground in a year, about 61 are already taken. In about 1 area in 10, people take more than the rain puts back.", "भारत साल भर में ज़मीन से जितना पानी सुरक्षित निकाल सकता है, उसके हर 100 लीटर में से लगभग 61 निकल चुके हैं। 10 में से लगभग 1 इलाक़े में लोग बारिश से लौटने वाले पानी से ज़्यादा निकाल रहे हैं।"],
    act: [["Catch the rain from your roof, for use or to send back into the ground.", "छत का बारिश का पानी जमा करें, इस्तेमाल के लिए या ज़मीन में वापस भेजने के लिए।"]], to: "/roof", go: ["Work out your roof", "अपनी छत का हिसाब देखें"] },
  { photo: "segregated_bin", who: "Solid Waste Management Rules, 2026", link: "https://pib.gov.in/PressReleasePage.aspx?PRID=2219676",
    says: ["Waste must be separated at source into four streams: wet, dry, sanitary and special care.", "कचरे को घर पर ही चार हिस्सों में बाँटना ज़रूरी है: गीला, सूखा, सैनिटरी और विशेष देखभाल वाला।"],
    means: ["Since 1 April 2026 every home needs four kinds of waste kept apart. Peels can become compost and paper can be used again, but only if they are never mixed.", "1 अप्रैल 2026 से हर घर को चार तरह का कचरा अलग रखना है। छिलकों से खाद और काग़ज़ से फिर काग़ज़ बन सकता है, पर तभी जब वे मिले न हों।"],
    act: [["Kitchen waste in one bin, clean paper and plastic in another.", "रसोई का कचरा एक डिब्बे में, साफ़ काग़ज़ और प्लास्टिक दूसरे में।"], ["Wrap pads and diapers. Keep bulbs, old medicines and paint tins aside.", "पैड और डायपर लपेटकर दें। बल्ब, पुरानी दवाएँ और पेंट के डिब्बे अलग रखें।"]], to: "/act?do=segregated_bin", go: ["Send a photo and earn a leaf", "फ़ोटो भेजें और पत्ता पाएँ"] },
  { photo: "shade", who: "US Environmental Protection Agency", link: "https://19january2017snapshot.epa.gov/heat-islands/using-trees-and-vegetation-reduce-heat-islands_.html",
    says: ["Shaded surfaces may be 11 to 25°C cooler than the peak temperatures of unshaded materials.", "छाँव वाली सतहें, धूप वाली सतहों के सबसे ऊँचे तापमान से 11 से 25°C तक ठंडी रह सकती हैं।"],
    means: ["Under a grown tree the ground stays far cooler than the ground in the sun next to it.", "बड़े पेड़ के नीचे की ज़मीन, पास की धूप वाली ज़मीन से कहीं ज़्यादा ठंडी रहती है।"],
    act: [["Plant one where people walk or wait, and water it through its first summers.", "जहाँ लोग चलते या रुकते हैं वहाँ एक पेड़ लगाएँ, और पहली गर्मियों में पानी दें।"]], to: "/act?do=sapling", go: ["Plant one", "एक पौधा लगाएँ"] },
  { photo: "water", who: "Muzembo and others, 2022", link: "https://pmc.ncbi.nlm.nih.gov/articles/PMC9099871/",
    says: ["A review of 565 reported cholera outbreaks in India names contaminated drinking water, including leaking pipelines, as a cause.", "भारत में हैज़े के 565 दर्ज प्रकोपों की समीक्षा में दूषित पीने का पानी, और टूटी पाइपलाइन, एक कारण बताए गए हैं।"],
    means: ["When a water pipe leaks beside a drain, the drain can get into your tap.", "नाली के पास पानी की पाइप टूटी हो, तो नाली का पानी आपके नल तक पहुँच सकता है।"],
    act: [["If the water smells or changes colour, boil it before you drink it.", "पानी से बदबू आए या रंग बदले, तो उबालकर ही पिएँ।"], ["Report the leak, so the whole lane is safe.", "टूटी पाइप की ख़बर दें, ताकि पूरी गली सुरक्षित रहे।"]], to: "/act?kind=water", go: ["Report a leak", "टूटी पाइप बताएँ"] },
  { photo: "report", who: "Buntaine and others, 2021", link: "https://pmc.ncbi.nlm.nih.gov/articles/PMC8307295/",
    says: ["In a trial on 160 waterways in China, water quality improved when volunteers' findings were sent to the government.", "चीन के 160 जलमार्गों पर हुए प्रयोग में पानी तब सुधरा जब स्वयंसेवकों की जानकारी सरकार को भेजी गई।"],
    means: ["Seeing a problem is not enough. It gets fixed when the right office hears about it.", "समस्या देख लेना काफ़ी नहीं है। वह तब ठीक होती है जब सही दफ़्तर तक बात पहुँचे।"],
    act: [["Take one photo and send it on to your city office from its page.", "एक फ़ोटो लें और उसी पेज से अपने नगर दफ़्तर को भेजें।"]], to: "/act", go: ["Report a problem", "समस्या बताएँ"] },
];
const TRY: Words[] = [["Heat index of 46°C with high relative humidity", "46°C हीट इंडेक्स और अधिक सापेक्ष आर्द्रता"], ["24-hour PM2.5 exceeded the NAAQS by a factor of three", "24 घंटे का PM2.5 NAAQS से तीन गुना अधिक रहा"], ["The block is categorised as over-exploited for groundwater", "यह ब्लॉक भूजल के लिए अति-दोहित श्रेणी में है"]];

/** The box: a hard line in, plain words out. */
function Ask({ lang }: { lang: Lang }) {
  const hi = lang === "hi", i = hi ? 1 : 0;
  const [text, setText] = useState("");
  const [state, setState] = useState<Plain | "loading" | null>(null);
  const [error, setError] = useState("");
  const send = async (words: string) => {
    if (words.trim().length < 12) { setError(hi ? "एक पूरी लाइन लिखें।" : "Write a whole line."); return; }
    setError("");
    setState("loading");
    try { setState(await api.plain(lang, words.trim())); } catch (e) { setError((e as Error).message); setState(null); }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void send(text); };
  return (
    <form className="plainask" onSubmit={submit}>
      <label htmlFor="hard">{hi ? "ख़बर, रिपोर्ट या चेतावनी की कोई कठिन लाइन यहाँ डालें" : "Paste a hard line from the news, a report or a warning"}</label>
      <textarea id="hard" rows={3} maxLength={1200} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="try dark">{TRY.map((x) => <button key={x[0]} type="button" onClick={() => { setText(x[i]); void send(x[i]); }}>{x[i]}</button>)}</div>
      <div className="row"><button className="btn" disabled={state === "loading"}>{state === "loading" ? (hi ? "समझा जा रहा है…" : "Working it out…") : hi ? "आसान शब्दों में बताएँ" : "Say it in plain words"}</button></div>
      {error && <p className="bad" role="alert">{error}</p>}
      <div aria-live="polite">{state && state !== "loading" && (
        <div className="plainsays">
          <h2>{state.means}</h2><p>{state.matters}</p>
          <ul className="lines">{state.do.map((d) => <li key={d}>{d}</li>)}</ul>
          <Listen lang={lang} text={`${state.means} ${state.matters} ${state.do.join(" ")}`} />
          <p className="note">{hi ? "Gemini ने लिखा, इसमें ग़लती हो सकती है। असली लेख भी देखें।" : "Written by Gemini, which can be wrong. Check the original too."}</p>
        </div>
      )}</div>
    </form>
  );
}

export default function Learn({ lang }: { lang: Lang }) {
  const hi = lang === "hi", i = hi ? 1 : 0;
  const { pm, place } = useNow();
  /** The dust of this hour next to the World Health Organization's limit for a day. */
  const here: ReactNode = pm !== null && <p className="here"><b>{pm.toFixed(0)}</b>{hi ? ` µg/m³ अभी ${placeLabel(place, true)} में। पूरे दिन के लिए WHO की सीमा 15 है, भारत की 60।` : ` µg/m³ right now in ${place.name === "Where I am" ? "your area" : place.name}. For a whole day the WHO limit is 15 and India's own limit is 60.`}</p>;
  return (
    <>
      <Sky title={hi ? "विशेषज्ञ, आसान शब्दों में" : "Experts, in plain words"}>
        <p>{hi ? "वैज्ञानिक जो कहते हैं, उसका आपके लिए क्या मतलब है, और आप क्या कर सकते हैं।" : "What scientists say, what it means for you, and what you can do about it."}</p>
      </Sky>
      <div className="page"><Ask lang={lang} /></div>
      <ol className="findings wrap">
        {CARDS.map((c, n) => (
          <li key={c.photo}>
            <img src={`/photos/easy/${c.photo}.webp`} width="640" height="480" alt="" loading="lazy" />
            <div>
              <blockquote><p>{c.says[i]}</p><a href={c.link} target="_blank" rel="noreferrer">{c.who}</a></blockquote>
              <h2>{c.means[i]}</h2>
              {n === 0 && here}
              <ul className="lines">{c.act.map((a) => <li key={a[0]}>{a[i]}</li>)}</ul>
              <div className="row"><Link className="plain" to={c.to}>{c.go[i]}<ArrowIcon /></Link><Listen lang={lang} text={`${c.means[i]} ${c.act.map((a) => a[i]).join(" ")}`} /></div>
            </div>
          </li>
        ))}
      </ol>
      <p className="note wrap end">{hi ? "आसान शब्द हमारे हैं, आँकड़े लिंक किए गए स्रोतों के। जागरूकता के लिए, चिकित्सा सलाह नहीं।" : "The plain words are ours and the figures come from the linked sources. For awareness, not medical advice."}</p>
    </>
  );
}
