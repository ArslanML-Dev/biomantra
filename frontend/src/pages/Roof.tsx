// Your roof: how much rainwater and solar electricity a roof of a chosen size could give in a year at any place in India.
import { useEffect, useState } from "react";
import type { Lang } from "../api";
import PlacePicker from "../components/PlacePicker";
import Problem from "../components/Problem";
import { chosenPlace, placeLabel, type Place } from "../places";
import { KG_CO2_PER_UNIT, MAX_KW, fetchClimate, kwFor, litres, subsidy, total, units, type Climate } from "../roof";
import Sky from "../components/Sky";

const AREA_KEY = "roofArea";
const MONTHS: [string, string][] = [["Jan", "जन"], ["Feb", "फ़र"], ["Mar", "मार्च"], ["Apr", "अप्रै"], ["May", "मई"], ["Jun", "जून"], ["Jul", "जुल"], ["Aug", "अग"], ["Sep", "सित"], ["Oct", "अक्टू"], ["Nov", "नव"], ["Dec", "दिस"]];
/** Two figures are enough for an estimate: 28,431 becomes 28,000. */
const about = (n: number): string => (n < 10 ? n.toFixed(0) : Number(n.toPrecision(2)).toLocaleString("en-IN"));

/** Twelve bars, January to December, with the best month named for screen readers. */
function Months({ values, unit, hi, className }: { values: number[]; unit: string; hi: boolean; className: string }) {
  const top = Math.max(...values, 1), i = hi ? 1 : 0, best = values.indexOf(Math.max(...values));
  return (
    <div className={`months ${className}`} role="img" aria-label={hi ? `सबसे ज़्यादा ${MONTHS[best][1]} में: ${about(values[best])} ${unit}` : `Most in ${MONTHS[best][0]}: ${about(values[best])} ${unit}`}>
      {values.map((v, m) => <span key={MONTHS[m][0]}><u>{m === best ? about(v) : ""}</u><i style={{ height: `${(v / top) * 100}px` }} /><small>{MONTHS[m][i]}</small></span>)}
    </div>
  );
}

export default function Roof({ lang }: { lang: Lang }) {
  const hi = lang === "hi";
  const [place, setPlace] = useState<Place>(chosenPlace);
  const [area, setArea] = useState(() => { const n = Number(localStorage.getItem(AREA_KEY)); return n >= 10 && n <= 200 ? n : 50; });
  const [climate, setClimate] = useState<Climate | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    setClimate(null);
    fetchClimate(place).then((c) => live && setClimate(c)).catch(() => live && setFailed(true));
    return () => { live = false; };
  }, [place, tries]);
  const size = (n: number) => { setArea(n); localStorage.setItem(AREA_KEY, String(n)); };

  const kw = kwFor(area), water = climate ? litres(total(climate.rain), area) : 0, power = climate ? units(total(climate.sun), kw) : 0;
  return (
    <>
      <Sky long title={!climate ? (hi ? "आपकी छत क्या दे सकती है" : "What your roof can give")
          : hi ? `आपकी छत साल में लगभग ${about(water)} लीटर पानी और ${about(power)} यूनिट बिजली दे सकती है` : `Your roof could give about ${about(water)} litres of water and ${about(power)} units of electricity a year`}>
        <PlacePicker lang={lang} place={place} onPlace={setPlace} />
      </Sky>
      <div className="page rooftop">
        <label className="size">{hi ? "छत का खुला हिस्सा, जहाँ छाया नहीं पड़ती" : "Open roof with no shade on it"}
          <output>{area} m² <small>({Math.round(area * 10.764 / 10) * 10} sq ft)</small></output>
          <input type="range" min={10} max={200} step={5} value={area} onChange={(e) => size(Number(e.target.value))} aria-valuetext={`${area} m²`} /></label>
        {failed && <Problem text={hi ? "पिछले सालों का मौसम अभी नहीं मिल रहा।" : "Past weather is not available right now."} lang={lang} onRetry={() => setTries((n) => n + 1)} />}
        {!climate && !failed && <div aria-busy="true"><div className="skel big" /><div className="skel" /></div>}
        {climate && (
          <div className="halves roofs">
            <section>
              <h2>{hi ? "बारिश" : "Rain"}</h2>
              <Months className="wet" hi={hi} unit={hi ? "लीटर" : "litres"} values={climate.rain.map((mm) => litres(mm, area))} />
              <p>{hi ? `औसत साल में ${about(water)} लीटर, यानी 1,000 लीटर की टंकी ${about(water / 1000)} बार। सबसे सूखे साल में ${about(litres(climate.driest, area))} लीटर।`
                : `${about(water)} litres in an average year, or a 1,000 litre tank filled ${about(water / 1000)} times. In the driest of the five years, ${about(litres(climate.driest, area))} litres.`}</p>
              <ol className="todo">
                <li>{hi ? "बारिश से पहले छत और नाली साफ़ करें।" : "Clean the roof and gutters before the rains."}</li>
                <li>{hi ? "पहली बारिश का पानी बहने दें। वह छत की गंदगी धोता है।" : "Let the first rain run off. It washes the roof."}</li>
                <li>{hi ? "बाकी पानी जाली से छानकर ढकी टंकी में रखें, या गड्ढे से ज़मीन में उतारें।" : "Send the rest through a mesh into a covered tank, or into a pit that refills the groundwater."}</li>
                <li>{hi ? "इससे सफ़ाई, पौधे और शौचालय का काम करें। पीना हो तो पहले छानें और खौलाएँ।" : "Use it for cleaning, plants and toilets. Filter and boil it before drinking."}</li>
              </ol>
            </section>
            <section>
              <h2>{hi ? "धूप" : "Sun"}</h2>
              <Months className="sunny" hi={hi} unit={hi ? "यूनिट" : "units"} values={climate.sun.map((s) => units(s, kw))} />
              <p>{hi ? `${kw} kW के पैनल से महीने में औसतन ${about(power / 12)} यूनिट। अपने बिजली बिल के यूनिट से मिलाएँ। ग्रिड की बिजली के मुक़ाबले साल में लगभग ${(power * KG_CO2_PER_UNIT / 1000).toFixed(1)} टन CO₂ कम।`
                : `${kw} kW of panels gives about ${about(power / 12)} units a month on average. Compare that with the units on your bill. Against grid electricity, it avoids about ${(power * KG_CO2_PER_UNIT / 1000).toFixed(1)} tonnes of CO₂ a year.`}
                {area / 10 > MAX_KW && (hi ? ` यहाँ ${MAX_KW} kW से ज़्यादा नहीं गिना।` : ` We stop counting at ${MAX_KW} kW.`)}</p>
              <ol className="todo">
                <li>{hi ? "बिजली बिल में महीने के यूनिट देखें, उतने ही kW लगवाएँ।" : "Look up the monthly units on your bill, and size the panels to that."}</li>
                <li>{hi ? `घरों को ${kw} kW पर ₹${subsidy(kw).toLocaleString("en-IN")} तक की केंद्र सरकार की मदद मिल सकती है (PM सूर्य घर, सीमा ₹78,000)। शर्तें पोर्टल पर देखें।` : `A home can get up to ₹${subsidy(kw).toLocaleString("en-IN")} from the central government for ${kw} kW (PM Surya Ghar, at most ₹78,000). Check the current rules on the portal.`}</li>
                <li><span>{hi ? "सिर्फ़ सरकारी पोर्टल से आवेदन करें।" : "Apply only through the official portal."} <a href="https://pmsuryaghar.gov.in/" target="_blank" rel="noreferrer">pmsuryaghar.gov.in</a></span></li>
                <li>{hi ? "फ़्लैट में रहते हैं? सोसाइटी से साझी छत के बारे में पूछें।" : "In a flat? Ask your housing society about the shared roof."}</li>
              </ol>
            </section>
          </div>
        )}
        <p className="note end">{climate && (hi ? `${placeLabel(place, true)} के आसपास ${climate.from} से ${climate.to} का औसत, Open-Meteo के पुराने मौसम के आँकड़ों से। ` : `Averages for the area around ${place.name === "Where I am" ? "you" : place.name === "Campus" ? "the campus" : placeLabel(place, false)}, ${climate.from} to ${climate.to}, from Open-Meteo's past weather data. `)}
          {hi ? "यह अनुमान है, किसी इंजीनियर की जाँच नहीं। माना गया है कि बारिश का 80% पकड़ में आता है, 1 kW को 10 m² चाहिए, और धूप की एक चौथाई ऊर्जा गर्मी, धूल और तारों में चली जाती है। पैनल और टंकी एक ही छत पर हो सकते हैं।"
            : "This is an estimate, not a survey. It assumes 80% of the rain is caught, 1 kW needs 10 m², and a quarter of the solar energy is lost to heat, dust and wiring. Panels don't stop a roof from collecting rain."}</p>
      </div>
    </>
  );
}
