// The reports on an OpenStreetMap map: orange is waiting, green is clean.
import { CircleMarker, MapContainer, Tooltip, TileLayer } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import type { Hotspot, Lang } from "../api";
import { placeName, stepText } from "./ReportSteps";

const CAMPUS: [number, number] = [28.4725, 77.4889]; // same default as backend config LAT/LON

export default function SpotMap({ spots, lang, onPick }: { spots: Hotspot[]; lang: Lang; onPick: (id: number) => void }) {
  const centre: [number, number] = spots[0] ? [spots[0].lat, spots[0].lon] : CAMPUS;
  return (
    <div className="mapbox">
      <MapContainer center={centre} zoom={spots.length ? 15 : 14} scrollWheelZoom={false} style={{ height: "100%" }}>
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {spots.map((s) => (
          <CircleMarker key={s.id} center={[s.lat, s.lon]} radius={12} eventHandlers={{ click: () => onPick(s.id) }}
            pathOptions={{ color: "#fff", weight: 2, fillColor: s.open ? "#b83a17" : "#0b6a4e", fillOpacity: 1 }}>
            <Tooltip>{placeName(s, lang)}: {stepText(s, lang)}</Tooltip>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
