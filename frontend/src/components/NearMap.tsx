// The nearby places as numbered pins, in the order of the list.
import { divIcon } from "leaflet";
import { Marker, Tooltip } from "react-leaflet";
import type { Point } from "../near";
import type { Thing } from "../pages/Near";
import PlainMap from "./PlainMap";

export default function NearMap({ me, things }: { me: Point; things: Thing[] }) {
  return (
    <PlainMap points={[[me.lat, me.lon], ...things.slice(0, 8).map((x): [number, number] => [x.lat, x.lon])]}>
      <Marker position={[me.lat, me.lon]} icon={divIcon({ className: "pin me", iconSize: [18, 18] })} interactive={false} keyboard={false} />
      {things.map((x, n) => (
        <Marker key={`${x.lat},${x.lon}`} position={[x.lat, x.lon]} title={x.name} icon={divIcon({ className: "pin", iconSize: [26, 26], html: String(n + 1) })}>
          <Tooltip direction="top" offset={[0, -12]}>{x.name}</Tooltip>
        </Marker>
      ))}
    </PlainMap>
  );
}
