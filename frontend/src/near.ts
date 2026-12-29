// Distances on the ground, and a short walking order through several spots.
import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";

/** Where /api/near and /api/find live: this website, or the live one from inside the phone app. */
export const BASE = Capacitor.isNativePlatform() ? "https://biomantra.vercel.app" : "";

export type Point = { lat: number; lon: number };

/** Metres between two points (haversine). */
export function metres(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/** "40 m" or "1.2 km". */
export const distance = (m: number, hi = false): string =>
  m < 1000 ? `${Math.max(10, Math.round(m / 10) * 10)} ${hi ? "मी" : "m"}` : `${(m / 1000).toFixed(1)} ${hi ? "किमी" : "km"}`;

/** Where the person is now. */
export async function whereAmI(): Promise<Point> {
  const { coords } = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 20000 });
  return { lat: coords.latitude, lon: coords.longitude };
}

/** Order the stops so each next one is the nearest left. Good enough for a dozen spots. */
export function walkingOrder<T extends Point>(stops: T[], from: Point): T[] {
  const left = [...stops], order: T[] = [];
  let at = from;
  while (left.length) {
    const next = left.reduce((a, b) => (metres(at, b) < metres(at, a) ? b : a));
    left.splice(left.indexOf(next), 1);
    order.push(next);
    at = next;
  }
  return order;
}

/** Google Maps walking directions through the stops, starting where the phone is. */
export function walkLink(stops: Point[]): string {
  const at = (p: Point) => `${p.lat},${p.lon}`;
  const q = new URLSearchParams({ api: "1", travelmode: "walking", destination: at(stops[stops.length - 1]) });
  if (stops.length > 1) q.set("waypoints", stops.slice(0, -1).map(at).join("|"));
  return `https://www.google.com/maps/dir/?${q}`;
}

/** Directions in Google Maps. */
export function mapsLink(from: Point, to: Point, walking: boolean): string {
  const q = new URLSearchParams({ api: "1", origin: `${from.lat},${from.lon}`, destination: `${to.lat},${to.lon}`, travelmode: walking ? "walking" : "driving" });
  return `https://www.google.com/maps/dir/?${q}`;
}
