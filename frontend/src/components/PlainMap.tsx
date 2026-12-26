// An OpenStreetMap map that other pages put their own pins and lines on.
import { useEffect, type ReactNode } from "react";
import { latLngBounds, type LatLngTuple } from "leaflet";
import { MapContainer, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import { reducedMotion } from "./hooks";

/** Keeps every given point in view; moves again when the points change. */
function Fit({ points }: { points: LatLngTuple[] }) {
  const map = useMap();
  const key = points.map((p) => [p[0], p[1]].map((n) => n.toFixed(3)).join()).join(" ");
  useEffect(() => { if (points.length) map.fitBounds(latLngBounds(points), { padding: [36, 36], maxZoom: 16, animate: !reducedMotion() }); }, [key, map]); // eslint-disable-line react-hooks/exhaustive-deps -- key stands for the points
  return null;
}

export default function PlainMap({ points, children, className = "" }: { points: LatLngTuple[]; children: ReactNode; className?: string }) {
  return (
    <div className={`mapbox ${className}`}>
      <MapContainer center={points[0] ?? [22.5, 80]} zoom={points.length > 1 ? 5 : 14} scrollWheelZoom={false} style={{ height: "100%" }}>
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <Fit points={points} />
        {children}
      </MapContainer>
    </div>
  );
}
