// Vercel function: places in India that match typed words, from Photon (OpenStreetMap). Photon does not answer
// requests that come straight from the website, so they go through here. It takes only words and a position.
export const config = { maxDuration: 15 };

const HEADERS = { "Access-Control-Allow-Origin": "*", "X-Content-Type-Options": "nosniff" }; // the phone app calls it from another origin

export async function GET(request: Request): Promise<Response> {
  const asked = new URL(request.url, "https://biomantra.vercel.app").searchParams;
  const words = (asked.get("q") ?? "").trim(), lat = Number(asked.get("lat") ?? NaN), lon = Number(asked.get("lon") ?? NaN);
  if (!words || words.length > 100 || !(lat > 6 && lat < 38) || !(lon > 67 && lon < 98)) return Response.json({ error: "Type a place name" }, { status: 400, headers: HEADERS });
  const q = new URLSearchParams({ q: words, limit: "6", lat: lat.toFixed(2), lon: lon.toFixed(2), bbox: "68,6,98,37" });
  try {
    const resp = await fetch(`https://photon.komoot.io/api/?${q}`, { headers: { "User-Agent": "places-nearby/1.0", Accept: "application/json" }, signal: AbortSignal.timeout(10000) });
    if (!resp.ok) throw new Error(String(resp.status));
    const { features } = await resp.json() as { features: unknown[] };
    return Response.json({ features }, { headers: { ...HEADERS, "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" } });
  } catch {
    return Response.json({ error: "Place search did not answer" }, { status: 502, headers: HEADERS });
  }
}
