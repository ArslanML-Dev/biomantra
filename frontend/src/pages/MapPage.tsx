// Map: forecast circle in the category colour around the campus, markers for open dumping hotspots.
import { useEffect, useState } from "react";
import { Circle, CircleMarker, MapContainer, Popup, TileLayer } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { api, cachedForecast, type Forecast, type Hotspot, type Lang } from "../api";
import { categoryName } from "../i18n";

const CAMPUS: [number, number] = [28.4725, 77.4889]; // same default as backend config LAT/LON

export default function MapPage({ lang }: { lang: Lang }) {
  const [forecast, setForecast] = useState<Forecast | null>(() => cachedForecast(lang));
  const [showCleaned, setShowCleaned] = useState(false);
  const [hotspots, setHotspots] = useState<Hotspot[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    api.forecast(lang).then(setForecast).catch((e: Error) => setError(e.message));
    api.hotspots().then(setHotspots).catch((e: Error) => setError(e.message));
  }, [lang]);

  const open = hotspots.filter((h) => h.open);
  const cleaned = hotspots.filter((h) => !h.open);
  const center: [number, number] = forecast ? [forecast.location.lat, forecast.location.lon] : CAMPUS;
  const hi = lang === "hi";

  // The map always renders (even before or without a forecast), so a slow server never leaves a blank page.
  return (
    <div className="fadein">
      <div className="eyebrow">{hi ? "कैंपस नक्शा" : "Campus map"}</div>
      <h2>{hi ? "हवा और हॉटस्पॉट" : "Air & hotspots"}</h2>
      {error && <p className="error">{error}</p>}
      <div className="maphead" style={forecast ? ({ "--cat": forecast.color } as React.CSSProperties) : undefined}>
        {forecast
          ? <span className="chip"><span className="dot" />{categoryName(lang, forecast.category)} · {forecast.pm25_tomorrow.toFixed(0)} µg/m³</span>
          : <span className="skel chip-skel light" />}
        <span className="muted">{open.length} {hi ? "खुले हॉटस्पॉट" : `open hotspot${open.length === 1 ? "" : "s"}`} · {cleaned.length} {hi ? "साफ़" : "cleaned"}</span>
        <label className="switch"><input type="checkbox" checked={showCleaned} onChange={(e) => setShowCleaned(e.target.checked)} />
          <span>{hi ? "साफ़ किए गए दिखाएँ" : "Show cleaned"}</span></label>
      </div>
      <div className="mapbox">
        <MapContainer center={center} zoom={13} style={{ height: "100%" }}>
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
          {forecast && (
            <Circle center={center} radius={3000}
              pathOptions={{ color: forecast.color, weight: 1.5, fillColor: forecast.color, fillOpacity: 0.16 }}>
              <Popup>{hi ? "पूर्वानुमान क्षेत्र" : "Forecast area"}: {categoryName(lang, forecast.category)}, {forecast.pm25_tomorrow.toFixed(0)} µg/m³ {hi ? "कल" : "tomorrow"}</Popup>
            </Circle>
          )}
          {open.map((h) => (
            <CircleMarker key={h.id} center={[h.lat, h.lon]} radius={8}
              pathOptions={{ color: "#fff", weight: 2, fillColor: "#d64532", fillOpacity: 0.95 }}>
              <Popup><b>{hi ? "कचरा हॉटस्पॉट" : "Dumping hotspot"} #{h.id}</b><br />{hi ? "रिपोर्ट" : "Reported"} {new Date(h.created_at).toLocaleString()}<br />
                {hi ? "सत्यापित सफ़ाई होने तक खुला" : "Open until a verified clean-up"}</Popup>
            </CircleMarker>
          ))}
          {showCleaned && cleaned.map((h) => (
            <CircleMarker key={h.id} center={[h.lat, h.lon]} radius={7}
              pathOptions={{ color: "#fff", weight: 2, fillColor: "#11804a", fillOpacity: 0.9 }}>
              <Popup><b>{hi ? "साफ़ किया गया" : "Cleaned up"} #{h.id}</b><br />{h.cleaned_at && new Date(h.cleaned_at).toLocaleString()}</Popup>
            </CircleMarker>
          ))}
        </MapContainer>
      </div>
      <div className="legend">
        <span><i style={{ background: "#d64532" }} />{hi ? "खुला हॉटस्पॉट" : "Open hotspot"}</span>
        <span><i style={{ background: "#11804a" }} />{hi ? "साफ़ किया गया" : "Cleaned up"}</span>
        <span><i className="ring" style={{ borderColor: forecast?.color ?? "#999" }} />{hi ? "पूर्वानुमान क्षेत्र (3 किमी)" : "Forecast area (3 km)"}</span>
      </div>
    </div>
  );
}
