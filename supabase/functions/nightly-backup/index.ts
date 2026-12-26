// Nightly backup of the Bio Mantra tables and photos into the private "backups" storage bucket (docs/BACKUPS.md).
// Started by the database's own scheduler with a secret that is kept only in the database's vault.
import postgres from "npm:postgres@3.4.5";

const SCHEMA = "biomantra", BUCKET = "backups", KEEP_DAYS = 30, PHOTOS_PER_RUN = 200;
const SKIP = ["photos", "sessions", "backup_runs"]; // photos are saved one by one below; sign-ins need no backup
const STORAGE = `${Deno.env.get("SUPABASE_URL")}/storage/v1`;
const KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const AUTH = { Authorization: `Bearer ${KEY}`, apikey: KEY };

/** Save one file in the bucket, replacing an older one with the same name. */
async function save(path: string, body: Uint8Array, type: string): Promise<void> {
  const resp = await fetch(`${STORAGE}/object/${BUCKET}/${path}`, { method: "POST", headers: { ...AUTH, "Content-Type": type, "x-upsert": "true" }, body });
  if (!resp.ok) throw new Error(`saving ${path.split("/")[0]} failed: ${resp.status}`);
}

/** Compress text with gzip. */
async function gzip(text: string): Promise<Uint8Array> {
  return new Uint8Array(await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer());
}

Deno.serve(async (request) => {
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
  try {
    const [allowed] = await sql`SELECT 1 FROM vault.decrypted_secrets WHERE name = 'backup_secret'
                                AND decrypted_secret = ${request.headers.get("x-backup-secret") ?? ""}`;
    if (!allowed) return new Response("not allowed", { status: 403 });

    // All tables as they were at one moment.
    let rows = 0;
    const tables: Record<string, unknown> = {};
    await sql.begin("isolation level repeatable read read only", async (tx) => {
      const names = await tx`SELECT tablename FROM pg_tables WHERE schemaname = ${SCHEMA} ORDER BY tablename`;
      for (const { tablename } of names) {
        if (SKIP.includes(tablename)) continue;
        const [{ data }] = await tx`SELECT COALESCE(json_agg(t), '[]') AS data FROM ${tx(SCHEMA)}.${tx(tablename)} t`;
        tables[tablename] = data;
        rows += data.length;
      }
    });
    const today = new Date().toISOString().slice(0, 10);
    const file = await gzip(JSON.stringify({ made_at: new Date().toISOString(), tables }));
    await save(`db/${today}.json.gz`, file, "application/gzip");

    // Photos never change, so each one is saved once.
    const missing = await sql`SELECT p.name FROM ${sql(SCHEMA)}.photos p WHERE NOT EXISTS
      (SELECT 1 FROM storage.objects o WHERE o.bucket_id = ${BUCKET} AND o.name = 'photos/' || p.name) LIMIT ${PHOTOS_PER_RUN}`;
    for (const { name } of missing) {
      const [photo] = await sql`SELECT data FROM ${sql(SCHEMA)}.photos WHERE name = ${name}`;
      if (photo) await save(`photos/${name}`, photo.data, name.endsWith(".webp") ? "image/webp" : "image/jpeg");
    }

    // Daily files older than KEEP_DAYS go; the first of each month stays.
    const old = await sql`SELECT name FROM storage.objects WHERE bucket_id = ${BUCKET} AND name LIKE 'db/%'
      AND name NOT LIKE '%-01.json.gz' AND created_at < now() - ${`${KEEP_DAYS} days`}::interval`;
    if (old.length) {
      await fetch(`${STORAGE}/object/${BUCKET}`, { method: "DELETE", headers: { ...AUTH, "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: old.map((o) => o.name) }) });
    }
    await sql`INSERT INTO ${sql(SCHEMA)}.backup_runs (at, table_rows, photos, bytes)
              VALUES (${new Date().toISOString().slice(0, 19) + "+00:00"}, ${rows}, ${missing.length}, ${file.length})`;
    return Response.json({ rows, photos: missing.length, bytes: file.length });
  } catch (err) {
    console.error("backup failed:", (err as Error).message);
    return new Response("backup failed", { status: 500 });
  } finally {
    await sql.end();
  }
});
