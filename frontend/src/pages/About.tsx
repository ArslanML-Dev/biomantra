// About: real model metrics from /meta vs the baselines, data sources, limitations and disclaimers.
import { useEffect, useState } from "react";
import { api, type Metrics } from "../api";
import Problem from "../components/Problem";

const MODELS = [["persistence", "Persistence"], ["linear", "Linear"], ["lightgbm", "LightGBM (used)"]] as const;

export default function About() {
  const [metrics, setMetrics] = useState<Metrics | null>(null);
  const [error, setError] = useState("");

  const load = () => { setError(""); api.meta().then((m) => setMetrics(m.model_metrics)).catch((e: Error) => setError(e.message)); };
  useEffect(load, []);

  return (
    <div className="page prose">
      <section>
        <h1>About and accuracy</h1>
        <p>Bio Mantra forecasts tomorrow's PM2.5 for the campus area, explains it in plain English/Hindi, and rewards
          eco-actions only when a live photo passes an anti-fraud check and an AI check. Uncertain cases go to a human reviewer.</p>
      </section>

      <section>
        <h2>Forecast model results (test set)</h2>
        {error && <Problem text={error} lang="en" onRetry={load} />}
        {!metrics && !error && <div className="skel page-tall" aria-busy="true" />}
        {metrics && (
          <>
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
          <p className="note">Next-24 h weather: actual observed weather was used in training as a stand-in for a forecast; the live app uses the Open-Meteo forecast, which has errors, so real accuracy will be somewhat lower than these test scores.</p>
        </section>
      )}

      <section>
        <h2>Data sources</h2>
        <ul>
          <li>PM2.5: Open-Meteo Air Quality API (CAMS model data), hourly, from Aug 2022. OpenWeather was planned but no API key was used.</li>
          <li>Weather: Open-Meteo historical archive and forecast APIs (temperature, humidity, wind, rain).</li>
          <li>Photo AI: Ultralytics YOLOv8n pretrained on the COCO dataset.</li>
          <li>Map tiles, routes and nearby places: © OpenStreetMap contributors, through OSRM (routes), Photon (place search) and Overpass (nearby places).</li>
          <li>Asthma first steps on the Help page: NHS, United Kingdom.</li>
          <li>Photos: Gautam Buddha University by Him2586 (CC BY-SA 3.0), Greater Noida expressway by ⌡K (CC BY-SA 2.0), burning waste by Biswarup Ganguly (CC BY 3.0), all from Wikimedia Commons, resized. The haze and evening light are added by this site.</li>
        </ul>
      </section>

      <section>
        <h2>Limitations (please read)</h2>
        <ul>
          <li><strong>Modelled data:</strong> PM2.5 values are modelled/reanalysis estimates for a grid cell, not readings from a ground monitoring station.</li>
          <li><strong>COCO stand-in classes:</strong> COCO has no "sapling" or "dustbin" class. We use "potted plant" for saplings and
            bottles/cups/bowls/cutlery as "litter" for bins, clean-ups and dumping reports. The AI can be fooled and often is unsure, so a person checks uncertain cases.</li>
          <li><strong>Hourly outlook:</strong> the hour by hour bars on Today are Open-Meteo's CAMS model forecast, not our LightGBM model
            (which predicts only tomorrow's 24-hour mean). The advice there is general awareness, not medical advice.</li>
          <li><strong>The picture is not a camera:</strong> the haze on the photo is drawn from the PM2.5 number of the chosen hour. It shows more or less dust, not what the campus looks like at that moment.</li>
          <li><strong>Cleaner way:</strong> the dust you breathe on a trip is an estimate from travel time without traffic, average breathing rates and the area's PM2.5. Air right beside a busy road is worse than the area average.</li>
          <li><strong>Prototype scope:</strong> a student project for one campus. Accounts have a username and password but no email or ID check, so a name is what the person typed. Not for real-world enforcement.</li>
          <li><strong>Privacy:</strong> report photos, their time and their place are public once checked. Who sent them is not shown with the report. Places you search and your position, when you use it, go to the map and weather services above to get an answer; we do not keep them.</li>
          <li><strong>GenAI text:</strong> the daily brief and the "Ask Bio Mantra" assistant are written by Google Gemini on the server.
            Gemini only gets the forecast number, its CPCB category and the model's reason, but AI text can still be wrong. Without a Gemini key
            (or if it fails) the brief is hidden and questions get a fixed answer.</li>
          <li>Anti-fraud checks (server time, geofence, near-duplicate photo hash) raise the bar but cannot stop every trick, e.g. photographing a screen.</li>
        </ul>
      </section>

      <section>
        <h2>Health note</h2>
        <p>This is general awareness, not medical advice.</p>
        <p>यह सामान्य जानकारी है, चिकित्सा सलाह नहीं।</p>
      </section>
    </div>
  );
}
