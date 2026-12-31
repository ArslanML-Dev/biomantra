// About: real model metrics from /meta vs the baselines, data sources, limitations and disclaimers.
import { useEffect, useState } from "react";
import { api, type Checks, type Metrics } from "../api";
import { PHOTOS } from "../photos";
import Problem from "../components/Problem";
import Sky from "../components/Sky";

const MODELS = [["persistence", "Persistence"], ["linear", "Linear"], ["lightgbm", "LightGBM (used)"]] as const;

const CLAIMS = [["dumping_report", "Dumped waste", "two or more bottles, cups, bowls or cutlery"], ["segregated_bin", "Waste bin", "one bottle, cup, bowl or cutlery"],
  ["sapling", "Sapling", "a potted plant"]] as const;
const percent = (part: number, all: number) => all ? `${Math.round(100 * part / all)}%` : "none";

/** Days per real category (down) and forecast category (across). */
function Confusion({ title, labels, grid }: { title: string; labels: string[]; grid: number[][] }) {
  return (
    <div className="tablewrap">
      <table className="nowrap">
        <caption>{title}</caption>
        <thead><tr><th>Day was</th>{labels.map((l) => <th key={l} scope="col">{l}</th>)}</tr></thead>
        <tbody>{grid.map((row, i) => <tr key={labels[i]}><th scope="row">{labels[i]}</th>{row.map((n, j) => <td key={j} style={i === j ? { fontWeight: 700 } : undefined}>{n}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

/** The realistic tests: past weather forecasts, ground stations, seasons, categories and photos. */
function Tested({ c }: { c: Checks }) {
  return (
    <>
      <section className="wide">
        <h2>A realistic test of the forecast</h2>
        <p>One forecast a day from {c.backtest.start} to {c.backtest.end}, made only from what was known that morning, including the weather forecast of that morning.
          The live model was off by {c.cams_mae} µg/m³ on average from CAMS, the air model it learned from, and by {c.station_mae} µg/m³ from the ground station in Knowledge Park III.
          From March to August CAMS shows much more dust here than the station measures, so our number is then usually too high.</p>
        <div className="sidebyside">
        <div>
        <div className="tablewrap">
          <table className="nowrap">
            <thead><tr><th>Way to guess tomorrow</th><th>Off from CAMS</th><th>Off from the station</th></tr></thead>
            <tbody>{c.backtest.rows.map((r) => <tr key={r.name} style={r.name === "LightGBM, ECMWF forecast" ? { fontWeight: 700 } : undefined}><td>{r.name}</td><td>{r.cams}</td><td>{r.station}</td></tr>)}</tbody>
          </table>
        </div>
        <p className="note">Mean error in µg/m³, lower is better. Each quarter was predicted by a model trained only on earlier days. ECMWF and GFS are two weather services.
          "Usual for the date" is the average of earlier years.</p>
        </div>
        <div>
        <h3>By season</h3>
        <div className="tablewrap">
          <table className="nowrap">
            <thead><tr><th>Season</th><th>Off from CAMS</th><th>Same as last 24 h</th><th>Off from the station</th><th>Too high or low by</th></tr></thead>
            <tbody>{c.seasons.map((s) => <tr key={s.season}><td>{s.season}</td><td>{s.cams.mae}</td><td>{s.simple_cams}</td><td>{s.station.mae}</td><td>{s.station.bias > 0 ? "+" : ""}{s.station.bias}</td></tr>)}</tbody>
          </table>
        </div>
        </div>
        </div>
        <h3>Did it name the right category?</h3>
        <div className="sidebyside">
        <Confusion title="Days, checked against CAMS" labels={c.labels} grid={c.confusion_cams} />
        <Confusion title="Days, checked against the ground station" labels={c.labels} grid={c.confusion_station} />
        </div>
        <p className="note">Down: what the day was. Across: what the forecast said. Bold is right. <a href="https://github.com/ArslanML-Dev/biomantra/blob/master/docs/EVALUATION.md">Method, cities and all numbers</a></p>
      </section>
      <section>
        <h2>A test of the photo check</h2>
        <p>{c.photos.count} real photos that the AI had not seen, {c.photos.by_person ? "labelled by a person for this test" : "with labels that other people gave them for other purposes. A person still has to label them for this test"}.
          The AI misses most real waste, bins and saplings, and it takes a set table for waste.</p>
        <div className="tablewrap">
          <table className="nowrap">
            <thead><tr><th>Claim</th><th>Real ones not rejected</th><th>Approved alone</th><th>Of those, right</th></tr></thead>
            <tbody>{CLAIMS.map(([key, name]) => {
              const { approved_alone: a, approved_or_sent_to_a_person: b, true: real } = c.photos.claims[key];
              return <tr key={key}><td>{name}</td><td>{b.tp} of {real} ({percent(b.tp, real)})</td><td>{a.tp + a.fp}</td><td>{percent(a.tp, a.tp + a.fp)}</td></tr>;
            })}</tbody>
          </table>
        </div>
        <p className="note">What the AI really looks for: {CLAIMS.map(([, name, seen]) => `${name.toLowerCase()}: ${seen}`).join("; ")}.</p>
      </section>
    </>
  );
}

export default function About() {
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [checks, setChecks] = useState<Checks | null>(null);
  const [error, setError] = useState("");

  const load = () => { setError(""); api.meta().then((m) => { setMetrics(m.model_metrics); setChecks(m.checks ?? null); }).catch((e: Error) => setError(e.message)); };
  useEffect(load, []);

  return (
    <>
      <Sky title="About and accuracy" />
    <div className="page prose">
      <section className="opening">
        <p>Bio Mantra helps you stay safe from bad air, heat, storms and unsafe water, gets what spoils your area fixed, and shows what the rain and sun on your own roof could give. It forecasts tomorrow's
          PM2.5 for any place in India, picks times to go out that avoid dust and dangerous heat, and follows every report until a photo shows
          it is solved. A photo has to pass an anti-fraud check first. A model checks litter, and a person checks every other kind of report and anything unsure.</p>
      </section>

      <section>
        <h2>The problems it works on</h2>
        <ul>
          <li><strong>Heat and dust together.</strong> In ten Indian cities, deaths rose about 15% on two-day heatwaves (<a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC11790314/">de Bont and others, 2024</a>).
            In 620 cities in 36 countries, not including India, heat was linked to more deaths when PM2.5 was high (<a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC10702017/">Stafoggia and others, 2023</a>).
            So every "best time" here leaves out dangerous heat first and then looks for the cleanest air.</li>
          <li><strong>Burning waste.</strong> India and China together make about half of the world's particle pollution from burning household waste, by one model (<a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC8748894/">Gómez-Sanabria and others, 2022</a>).
            How much is burned is very uncertain. Report it with one photo from a safe distance.</li>
          <li><strong>Unsafe tap water.</strong> A review of 565 reported cholera outbreaks in India from 2011 to 2020 names dirty drinking water, including leaking pipes, as one of the causes (<a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC9099871/">Muzembo and others, 2022</a>).
            Report the tap, leak or sewer, and see on the Help page how to make water safe.</li>
          <li><strong>Storms and extreme weather.</strong> A study counted 55,456 reported lightning deaths in India from 2000 to 2022, about 2,400 a year (<a href="https://www.business-standard.com/india-news/central-and-eastern-india-account-for-77-of-lightning-deaths-new-study-126120101215_1.html">Business Standard, 2026</a>).
            Week ahead shows which of the next 7 days bring thunderstorms, heavy rain, dangerous heat, strong wind or severe cold, and Today warns you up to three days before.</li>
          <li><strong>Water and power at home.</strong> Groundwater and coal power are too big for one person, but a roof is not.
            Your roof works out how much rain and solar electricity yours could give, from five years of weather at your place.</li>
          <li><strong>Drains and trees.</strong> A blocked drain floods a road, and a cut tree takes its shade with it. Both can be reported and followed like any other problem.</li>
          <li><strong>Reports that reach someone.</strong> In a trial on 160 waterways in China, water got cleaner when volunteers' findings went to the government, while posters showing them made no measurable difference (<a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC8307295/">Buntaine and others, 2021</a>).
            So each open report has a button that sends it to the city office.</li>
        </ul>
        <p className="note">These studies explain why we built this. They do not show that Bio Mantra itself lowers illness or pollution.</p>
      </section>

      <section>
        <h2>First test of the forecast model</h2>
        {error && <Problem text={error} lang="en" onRetry={load} />}
        {!metrics && !error && <div className="skel page-tall" aria-busy="true" />}
        {metrics && (
          <>
            <p className="note">This is the test from when the model was made. It used the weather that really came and compared with CAMS only, so read the realistic test below as well.</p>
            <p className="note">Target: {metrics.model.target_label}{metrics.model.future_weather ? " · features: past data + next-24 h weather forecast" : ""} · {metrics.rows.toLocaleString()} hourly rows · test period {metrics.test_period[0]} → {metrics.test_period[1]} · data source: {metrics.data_source}</p>
            <div className="tablewrap">
              <table className="nowrap">
                <thead><tr><th>Model</th><th>MAE</th><th>RMSE</th><th>R²</th><th>Acc.</th><th>F1</th><th>Poor+</th></tr></thead>
                <tbody>
                  {MODELS.map(([key, label]) => {
                    const m = metrics[key];
                    return <tr key={key}><td>{label}</td><td>{m.mae}</td><td>{m.rmse}</td><td>{m.r2}</td><td>{m.acc_cat}</td><td>{m.macro_f1}</td><td>{m.recall_poor_plus}</td></tr>;
                  })}
                </tbody>
              </table>
            </div>
            <p className="note">Persistence = "tomorrow will be like now". Acc. = CPCB category accuracy, F1 = macro-F1, Poor+ = recall for Poor or worse days. MAE/RMSE in µg/m³; swipe the table sideways on a phone.</p>
          </>
        )}
      </section>

      {checks && <Tested c={checks} />}

      {metrics && (
        <section>
          <h2>Model experiments (LightGBM)</h2>
          <p className="note">Same rows and time-ordered split for every run. Chosen by validation MAE among the 24-hour-mean runs, because CPCB categories use 24-hour averages. MAE is only comparable within the same target.</p>
          <div className="tablewrap">
            <table className="nowrap">
              <thead><tr><th>Target</th><th>Features</th><th>Val MAE</th><th>Test MAE</th><th>Acc.</th><th>Poor+</th></tr></thead>
              <tbody>
                {metrics.experiments.map((e) => {
                  const chosen = e.target === metrics.model.target && e.future_weather === metrics.model.future_weather;
                  return (
                    <tr key={`${e.target}-${e.future_weather}`} style={chosen ? { fontWeight: 700 } : undefined}>
                      <td>{e.target === "mean24" ? "24-h mean" : "t+24 h"}</td>
                      <td>{e.future_weather ? "past + weather fc." : "past only"}{chosen ? " (used)" : ""}</td>
                      <td>{e.val_mae.lightgbm}</td><td>{e.test.lightgbm.mae}</td>
                      <td>{e.test.lightgbm.acc_cat}</td><td>{e.test.lightgbm.recall_poor_plus}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="note">Next-24 h weather: actual observed weather was used in training as a stand-in for a forecast; the live app uses the Open-Meteo forecast, which has errors. The realistic test above shows what that costs.</p>
        </section>
      )}

      <section>
        <h2>Data sources</h2>
        <ul>
          <li>PM2.5: Open-Meteo Air Quality API (CAMS model data), hourly, from Aug 2022. OpenWeather was planned but no API key was used.</li>
          <li>Weather: Open-Meteo historical archive and forecast APIs (temperature, "feels like" temperature, humidity, wind, rain).</li>
          <li>Photo AI: Ultralytics YOLOv8n pretrained on the COCO dataset.</li>
          <li>Map tiles and nearby places: © OpenStreetMap contributors, through Photon (place search) and Overpass (nearby places).</li>
          <li>First steps on the Help page: NHS, United Kingdom (asthma), Directorate General of Health Services, India (heat), National Disaster Management Authority, India (lightning), National Centre for Disease Control, India (floods) and CDC, United States (water).</li>
          <li>Week ahead: Open-Meteo forecast. Heavy rain starts at 64.5 mm and very heavy rain at 115.6 mm in a day, as the India Meteorological Department counts it. Strong wind is a gust of 62 km/h (gale force), and severe cold a night of 4°C or less.</li>
          <li>Your roof: Open-Meteo past weather for the last five full years. 80% of the rain caught, within the range for roofs in the <a href="https://www.indiawaterportal.org/articles/chapter-3-catchments">Rainwater Harvesting Trainers' Manual</a>; 10 m² for 1 kW, from the <a href="https://jbvnl.co.in/SOLAR/MNRE%20FAQ%20for%20consumer.pdf">Ministry of New and Renewable Energy</a>;
            0.727 kg of CO₂ for a unit of grid electricity in 2023-24, from the <a href="https://static-cdn.publive.online/saur-energy/media/pdf_files/2025/01cea-report.pdf">Central Electricity Authority</a>; government help as listed by the <a href="https://solar.delhi.gov.in/page/central-subsidy">Delhi Solar Portal</a>. That a quarter of the solar energy is lost is our own assumption.</li>
          <li>Heat limits: the "danger" (41 °C) and "extreme caution" (32 °C) levels of the NOAA heat index, applied to Open-Meteo's "feels like" temperature. The two are worked out differently, so treat them as a guide.</li>
          <li>Photos: burning waste by Biswarup Ganguly (CC BY 3.0), from Wikimedia Commons, resized. The haze and evening light are added by this site.
            <details><summary>All other photos, their makers and licences</summary><ul>{PHOTOS.map((p) => <li key={p.name}><a href={p.page}>{p.title}</a>, {p.by}, {p.licence}</li>)}</ul></details>
            They are from Wikimedia Commons, cropped and resized. Each shows the kind of thing it stands for, not a place reported here.</li>
        </ul>
      </section>

      <section>
        <h2>Limitations (please read)</h2>
        <ul>
          <li>Only English and Hindi are written by hand. The other ten languages are translated by AI and no speaker has checked them yet.</li>
          <li><strong>Pictures and voice:</strong> the Hindi voice there is synthetic (Kokoro-82M, Apache 2.0). It has not been tried yet with people who can't read. An account made with a picture lives on that phone only and can't be recovered on another one. Photos count anywhere in India.</li>
          <li><strong>Modelled data:</strong> PM2.5 values are modelled/reanalysis estimates for a grid cell, not readings from a ground monitoring station. Around Delhi they can be more than twice the measured value from March to August.</li>
          <li><strong>COCO stand-in classes:</strong> COCO has no "sapling" or "dustbin" class. We use "potted plant" for saplings and
            bottles/cups/bowls/cutlery as "litter" for bins, clean-ups and dumping reports. It misses most real ones and can be fooled by a set table, as the test above shows.</li>
          <li><strong>Smoke, water, drains and trees:</strong> no model here can judge these photos, so a person looks at each one. A photo cannot show that water is safe; only a lab test can.
            We do not test water and have no live water-quality data.</li>
          <li><strong>Heat:</strong> "feels like" is a forecast for the area in general. Direct sun, hot roads and heavy clothes make it worse.</li>
          <li><strong>Week ahead:</strong> a weather model's forecast, not an official warning. It can miss a sudden cloudburst and does not predict river floods.</li>
          <li><strong>Your roof:</strong> an estimate for a flat, unshaded roof from weather for the wider area. Tilt, shade and dust change it. Get a site check before you spend money.</li>
          <li><strong>Hourly outlook:</strong> the hour by hour bars on Today, and tomorrow's figure outside Greater Noida, are Open-Meteo's CAMS model forecast, not our LightGBM model
            (which predicts only tomorrow's 24-hour mean). The advice there is general awareness, not medical advice.</li>
          <li><strong>The picture is not a camera:</strong> the haze on the photo is drawn from the PM2.5 number of the chosen hour. It shows more or less dust, not what your place looks like at that moment.</li>
          <li><strong>In plain words:</strong> each card is our own short wording of the linked source. The box there is answered by Google Gemini, which can be wrong, so check the original before you rely on it.</li>
          <li><strong>Prototype scope:</strong> a student project. The forecast model was trained for Greater Noida only; every other place gets the CAMS model's figure. No local office runs or backs this site. Accounts have a username and password but no email or ID check, so a name is what the person typed. Not for real-world enforcement.</li>
          <li><strong>Privacy:</strong> report photos, their time and their place are public once checked. Who sent them is not shown with the report. Places you search and your position, when you use it, go to the map and weather services above to get an answer; we do not keep them.</li>
          <li><strong>GenAI text:</strong> the daily brief and the "Ask Bio Mantra" assistant are written by Google Gemini on the server.
            Gemini only gets the forecast number, its CPCB category and the model's reason, but AI text can still be wrong. Without a Gemini key
            (or if it fails) the brief is hidden and questions get a fixed answer.</li>
          <li>Anti-fraud checks (server time, a check that the photo was taken in India, near-duplicate photo hash) raise the bar but cannot stop every trick, e.g. photographing a screen.</li>
        </ul>
      </section>

      <section>
        <h2>Health note</h2>
        <p>This is general awareness, not medical advice.</p>
        <p>यह सामान्य जानकारी है, चिकित्सा सलाह नहीं।</p>
      </section>
    </div>
    </>
  );
}
