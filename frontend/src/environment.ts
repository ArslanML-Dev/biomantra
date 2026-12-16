// Full outdoor environment for any place, fetched on this device from Open-Meteo (free, no key):
// six CPCB pollutants → National AQI, plus UV index and heat stress. Runs in the browser, so it costs the server nothing.

export type Pollutant = "pm2_5" | "pm10" | "nitrogen_dioxide" | "ozone" | "sulphur_dioxide" | "carbon_monoxide";
export type Reading = { key: Pollutant; label: string; value: number; unit: string; index: number; band: Band };
export type Band = { name: string; hi: string; color: string; rank: number };
export type EnvSnapshot = {
  at: string; lat: number; lon: number;
  readings: Reading[]; aqi: number; band: Band; dominant: Reading;
  uv: number; uvBand: { name: string; hi: string; color: string; advice: string; adviceHi: string };
  temp: number; feelsLike: number; humidity: number; wind: number;
  heat: { name: string; hi: string; color: string; advice: string; adviceHi: string };
};

// CPCB National AQI bands and sub-index breakpoints (µg/m³; CO in mg/m³), from the CPCB NAQI report.
export const BANDS: Band[] = [
  { name: "Good", hi: "अच्छी", color: "#3b9a4b", rank: 1 },
  { name: "Satisfactory", hi: "संतोषजनक", color: "#8cbf4a", rank: 2 },
  { name: "Moderate", hi: "मध्यम", color: "#e0b83a", rank: 3 },
  { name: "Poor", hi: "खराब", color: "#e0853a", rank: 4 },
  { name: "Very poor", hi: "बहुत खराब", color: "#c9452f", rank: 5 },
  { name: "Severe", hi: "गंभीर", color: "#8e2a2a", rank: 6 },
];
const INDEX_EDGES = [0, 50, 100, 200, 300, 400, 500];
const BREAKPOINTS: Record<Pollutant, number[]> = {
  pm2_5: [0, 30, 60, 90, 120, 250, 380],
  pm10: [0, 50, 100, 250, 350, 430, 600],
  nitrogen_dioxide: [0, 40, 80, 180, 280, 400, 520],
  ozone: [0, 50, 100, 168, 208, 748, 1000],
  sulphur_dioxide: [0, 40, 80, 380, 800, 1600, 2100],
  carbon_monoxide: [0, 1, 2, 10, 17, 34, 50], // mg/m³
};
export const LABELS: Record<Pollutant, [string, string, string]> = {
  // [short label, what it is (EN), what it is (HI)]
  pm2_5: ["PM2.5", "Fine particles from vehicles, burning and dust; reach deep into the lungs.", "बहुत बारीक कण (गाड़ियाँ, जलाना, धूल); फेफड़ों में गहराई तक जाते हैं।"],
  pm10: ["PM10", "Coarser dust from roads, construction and soil.", "मोटी धूल: सड़क, निर्माण और मिट्टी से।"],
  nitrogen_dioxide: ["NO₂", "Mostly from traffic exhaust; irritates airways.", "ज़्यादातर गाड़ियों के धुएँ से; साँस की नली में जलन।"],
  ozone: ["O₃", "Forms in sunlight from traffic and industry gases; peaks in the afternoon.", "धूप में गाड़ियों/उद्योग की गैसों से बनती है; दोपहर में सबसे ज़्यादा।"],
  sulphur_dioxide: ["SO₂", "From coal and industry; sharp smell, irritates eyes and throat.", "कोयले और उद्योग से; आँख और गले में जलन।"],
  carbon_monoxide: ["CO", "From incomplete burning; reduces oxygen in the blood.", "अधूरे जलने से; खून में ऑक्सीजन कम करती है।"],
};

/** CPCB sub-index (0–500) for one pollutant by linear interpolation between breakpoints. */
export function subIndex(key: Pollutant, value: number): number {
  const bp = BREAKPOINTS[key];
  for (let i = 1; i < bp.length; i++) {
    if (value <= bp[i] || i === bp.length - 1) {
      const t = Math.min(1, Math.max(0, (value - bp[i - 1]) / (bp[i] - bp[i - 1])));
      return Math.round(INDEX_EDGES[i - 1] + t * (INDEX_EDGES[i] - INDEX_EDGES[i - 1]));
    }
  }
  return 500;
}

/** CPCB band for an AQI value. */
export const bandOf = (aqi: number): Band => BANDS[Math.min(5, Math.max(0, INDEX_EDGES.findIndex((e) => aqi <= e) - 1))] ?? BANDS[0];

/** WHO UV index categories with sun-safety advice. */
export function uvBand(uv: number) {
  if (uv < 3) return { name: "Low", hi: "कम", color: "#3b9a4b", advice: "No protection needed for most people.", adviceHi: "ज़्यादातर लोगों को सुरक्षा की ज़रूरत नहीं।" };
  if (uv < 6) return { name: "Moderate", hi: "मध्यम", color: "#e0b83a", advice: "Shade around midday; sunglasses and sunscreen if out long.", adviceHi: "दोपहर में छाँव लें; देर तक बाहर हों तो चश्मा और सनस्क्रीन।" };
  if (uv < 8) return { name: "High", hi: "ज़्यादा", color: "#e0853a", advice: "Cover up, hat and SPF 30+. Avoid 11 am–3 pm sun.", adviceHi: "ढककर रहें, टोपी और SPF 30+। 11 से 3 बजे की धूप से बचें।" };
  if (uv < 11) return { name: "Very high", hi: "बहुत ज़्यादा", color: "#c9452f", advice: "Stay in shade at midday; skin burns in under 20 minutes.", adviceHi: "दोपहर में छाँव में रहें; 20 मिनट से कम में त्वचा जल सकती है।" };
  return { name: "Extreme", hi: "अत्यधिक", color: "#7a3aa0", advice: "Avoid the midday sun entirely.", adviceHi: "दोपहर की धूप से पूरी तरह बचें।" };
}

/** Heat stress from the "feels like" temperature (NOAA heat-index categories, °C). */
export function heatBand(feels: number) {
  if (feels < 27) return { name: "Comfortable", hi: "आरामदायक", color: "#3b9a4b", advice: "No heat risk.", adviceHi: "गर्मी का कोई ख़तरा नहीं।" };
  if (feels < 32) return { name: "Caution", hi: "सावधानी", color: "#e0b83a", advice: "Drink water; tiredness is possible with long activity.", adviceHi: "पानी पिएँ; लंबी मेहनत से थकान हो सकती है।" };
  if (feels < 41) return { name: "Extreme caution", hi: "अधिक सावधानी", color: "#e0853a", advice: "Cramps and heat exhaustion possible. Rest in shade, drink often.", adviceHi: "ऐंठन और लू संभव। छाँव में आराम करें, बार-बार पानी पिएँ।" };
  if (feels < 54) return { name: "Danger", hi: "ख़तरा", color: "#c9452f", advice: "Heat exhaustion likely. Avoid outdoor exertion.", adviceHi: "लू की संभावना। बाहर मेहनत न करें।" };
  return { name: "Extreme danger", hi: "अत्यधिक ख़तरा", color: "#8e2a2a", advice: "Heat stroke risk. Stay in a cool place.", adviceHi: "लू लगने का ख़तरा। ठंडी जगह पर रहें।" };
}

/** Turn Open-Meteo "current" blocks into a snapshot (pure, so it can be tested). */
export function buildSnapshot(air: Record<string, number>, weather: Record<string, number>, lat: number, lon: number, at: string): EnvSnapshot {
  const keys = Object.keys(BREAKPOINTS) as Pollutant[];
  const readings: Reading[] = keys.filter((k) => typeof air[k] === "number").map((k) => {
    const value = k === "carbon_monoxide" ? air[k] / 1000 : air[k]; // Open-Meteo gives CO in µg/m³
    const index = subIndex(k, value);
    return { key: k, label: LABELS[k][0], value, unit: k === "carbon_monoxide" ? "mg/m³" : "µg/m³", index, band: bandOf(index) };
  });
  if (readings.length === 0) throw new Error("No air-quality data for this place right now.");
  const dominant = readings.reduce((a, b) => (b.index > a.index ? b : a), readings[0]);
  const aqi = dominant?.index ?? 0;
  return {
    at, lat, lon, readings, aqi, band: bandOf(aqi), dominant,
    uv: air.uv_index ?? 0, uvBand: uvBand(air.uv_index ?? 0),
    temp: weather.temperature_2m, feelsLike: weather.apparent_temperature, humidity: weather.relative_humidity_2m,
    wind: weather.wind_speed_10m, heat: heatBand(weather.apparent_temperature),
  };
}

/** Fetch the current environment for a place from Open-Meteo on this device. */
export async function fetchEnvironment(lat: number, lon: number): Promise<EnvSnapshot> {
  const q = `latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}&timezone=GMT`;
  const [air, weather] = await Promise.all([
    fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?${q}&current=pm2_5,pm10,nitrogen_dioxide,ozone,sulphur_dioxide,carbon_monoxide,uv_index`, { signal: AbortSignal.timeout(20000) }),
    fetch(`https://api.open-meteo.com/v1/forecast?${q}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m`, { signal: AbortSignal.timeout(20000) }),
  ]);
  if (!air.ok || !weather.ok) throw new Error(`Open-Meteo ${air.status}/${weather.status}`);
  const a = await air.json(); const w = await weather.json();
  return buildSnapshot(a.current, w.current, lat, lon, a.current.time);
}
