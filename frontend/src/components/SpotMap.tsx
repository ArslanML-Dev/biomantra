// The reports on an OpenStreetMap map. Waiting spots pulse and grow with the number of people who reported them;
// clean ones are green. Tapping one flies there.
import { useEffect, useMemo } from "react";
import { divIcon } from "leaflet";
import { MapContainer, Marker, TileLayer, Tooltip, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import type { Hotspot, Lang } from "../api";
import type { Point } from "../near";
import { chosenPlace } from "../places";
import { kindName, placeName, stepText } from "./ReportSteps";
import { reducedMotion } from "./hooks";

/** Moves the map to the chosen spot. */
function Follow({ spot }: { spot: Hotspot | undefined }) {
  const map = useMap();
  useEffect(() => {
    if (spot) map.flyTo([spot.lat, spot.lon], Math.max(map.getZoom(), 16), { animate: !reducedMotion(), duration: 0.8 });
  }, [spot?.id, map]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

const pin = (s: Hotspot, on: boolean) => {
  const size = Math.min(48, 26 + s.seen * 4);
  return divIcon({ className: `pin ${s.open ? "wait" : "ok"} ${on ? "on" : ""}`, iconSize: [size, size], html: `<i></i><b>${s.open ? s.seen + 1 : "✓"}</b>` });
};
const ME = divIcon({ className: "pin me", iconSize: [18, 18] });

type Props = { spots: Hotspot[]; picked?: Hotspot; me: Point | null; lang: Lang; onPick: (id: number) => void };

export default function SpotMap({ spots, picked, me, lang, onPick }: Props) {
  const centre = useMemo<[number, number]>(() => (spots[0] ? [spots[0].lat, spots[0].lon] : [chosenPlace().lat, chosenPlace().lon]), []); // eslint-disable-line react-hooks/exhaustive-deps -- only the first view
  return (
    <div className="mapbox">
      <MapContainer center={centre} zoom={spots.length ? 15 : 14} scrollWheelZoom={false} style={{ height: "100%" }}>
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <Follow spot={picked} />
        {me && <Marker position={[me.lat, me.lon]} icon={ME} interactive={false} keyboard={false} />}
        {spots.map((s) => (
          <Marker key={s.id} position={[s.lat, s.lon]} icon={pin(s, s.id === picked?.id)} eventHandlers={{ click: () => onPick(s.id) }}
            title={`${placeName(s, lang)}: ${stepText(s, lang)}`}>
            <Tooltip direction="top" offset={[0, -14]}>{kindName(s, lang)}, {placeName(s, lang)}: {stepText(s, lang)}</Tooltip>
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
