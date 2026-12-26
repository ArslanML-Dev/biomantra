// Vercel function: hospitals, chemists, parks and indoor places around a point, from OpenStreetMap (Overpass).
// Public Overpass servers refuse requests that come straight from a browser, so the website asks for them here.
// It only takes a kind and a position, so it cannot be used to relay anything else.
export const config = { maxDuration: 25 };

const KINDS: Record<string, { filter: string; around: number }> = {
  hospital: { filter: '["amenity"~"^(hospital|clinic)$"]', around: 5000 },
  chemist: { filter: '["amenity"="pharmacy"]', around: 4000 },
  park: { filter: '["leisure"~"^(park|garden)$"]', around: 4000 },
  indoor: { filter: '["leisure"~"^(sports_centre|fitness_centre)$"]', around: 5000 },
};
const MIRRORS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
const HEADERS = { "Access-Control-Allow-Origin": "*", "X-Content-Type-Options": "nosniff" }; // the phone app calls it from another origin

type Element = { lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };

/** Ask one server; an answer without a list counts as a failure. */
async function ask(mirror: string, query: string): Promise<Element[]> {
  const resp = await fetch(mirror, {
    method: "POST", body: new URLSearchParams({ data: query }), signal: AbortSignal.timeout(18000),
    headers: { "User-Agent": "places-nearby/1.0", Accept: "application/json" },
  });
  if (!resp.ok) throw new Error(String(resp.status));
  const { elements, remark } = await resp.json() as { elements?: Element[]; remark?: string };
  if (!Array.isArray(elements) || (remark && !elements.length)) throw new Error("no list");
  return elements;
}

export async function GET(request: Request): Promise<Response> {
  const q = new URL(request.url, "https://biomantra.vercel.app").searchParams;
  const kind = KINDS[q.get("what") ?? ""], lat = Number(q.get("lat") ?? NaN), lon = Number(q.get("lon") ?? NaN);
  if (!kind || !(lat > 6 && lat < 38) || !(lon > 67 && lon < 98)) return Response.json({ error: "Unknown kind or place" }, { status: 400, headers: HEADERS });
  const query = `[out:json][timeout:15];nwr${kind.filter}["name"](around:${kind.around},${lat.toFixed(3)},${lon.toFixed(3)});out center 80;`;
  try {
    const found = await Promise.any(MIRRORS.map((m) => ask(m, query)));
    const places = found.flatMap((e) => {
      const at = e.center ?? e, t = e.tags ?? {};
      return at.lat && at.lon && t.name ? [{ name: t.name, hi: t["name:hi"], en: t["name:en"], lat: at.lat, lon: at.lon,
        phone: t.phone ?? t["contact:phone"], open: t.opening_hours, emergency: t.emergency === "yes" }] : [];
    });
    return Response.json(places, { headers: { ...HEADERS, "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" } });
  } catch {
    return Response.json({ error: "The map service did not answer" }, { status: 502, headers: HEADERS });
  }
}
