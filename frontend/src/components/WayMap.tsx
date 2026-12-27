// The ways of a trip on the map: the chosen one bold, the others thin.
import { divIcon } from "leaflet";
import { Marker, Polyline } from "react-leaflet";
import type { Point } from "../near";
import type { Mode, Way } from "../routes";
import PlainMap from "./PlainMap";

const START = divIcon({ className: "pin me", iconSize: [18, 18] }), END = divIcon({ className: "pin wait", iconSize: [24, 24] });

export default function WayMap({ ways, mode, from, to }: { ways: Way[]; mode: Mode; from: Point; to: Point }) {
  const chosen = ways.find((w) => w.mode === mode)!;
  return (
    <PlainMap points={chosen.line}>
      {ways.filter((w) => w !== chosen).map((w) => <Polyline key={w.mode} positions={w.line} pathOptions={{ color: "#5b6b62", weight: 3, opacity: 0.55, dashArray: "2 7" }} />)}
      <Polyline key={`${mode} edge`} positions={chosen.line} pathOptions={{ color: "#fff", weight: 10, opacity: 0.9 }} />
      <Polyline key={mode} positions={chosen.line} pathOptions={{ color: "#0b6a4e", weight: 6, className: "wayline" }} />
      <Marker position={[from.lat, from.lon]} icon={START} interactive={false} keyboard={false} />
      <Marker position={[to.lat, to.lon]} icon={END} interactive={false} keyboard={false} />
    </PlainMap>
  );
}
