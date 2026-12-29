"""Put a nightly backup into an EMPTY database: python -m scripts.restore_backup 2026-12-27.json.gz [folder with photos]

Set DATABASE_URL to the new database first. It refuses a database that already has accounts, so it cannot overwrite anything.
"""
import gzip
import json
import sys
from pathlib import Path

import psycopg
from psycopg import sql

from app import db
from app.scoring import now_iso

ORDER = ["institutions", "users", "backup_codes", "actions", "hotspots", "report_log", "report_marks", "drives", "drive_people", "audit_log", "translations"]


def restore(conn: psycopg.Connection, tables: dict[str, list[dict]], photos: Path | None) -> dict[str, int]:
    """Fill the tables in an order that respects their links; returns the number of rows in each."""
    if conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]:
        raise SystemExit("This database already has accounts. Restore into an empty one.")
    conn.execute("DELETE FROM institutions")  # the seeded departments; the backup has its own
    unknown = set(tables) - set(ORDER) - {"schema_migrations"}
    if unknown:
        raise SystemExit(f"Add these tables to ORDER first: {sorted(unknown)}")
    for name in ORDER:
        conn.execute(sql.SQL("INSERT INTO {t} SELECT * FROM json_populate_recordset(NULL::{t}, %s::json)").format(t=sql.Identifier(name)),
                     (json.dumps(tables.get(name, [])),))
        if name in ("institutions", "users", "actions", "hotspots", "report_log", "drives", "audit_log"):  # new rows continue after the old ids
            conn.execute(sql.SQL("SELECT setval(pg_get_serial_sequence({n}, 'id'), (SELECT COALESCE(MAX(id), 0) + 1 FROM {t}), false)")
                         .format(n=sql.Literal(name), t=sql.Identifier(name)))
    for file in sorted(photos.iterdir()) if photos else []:
        conn.execute("INSERT INTO photos (name, data, created_at) VALUES (%s, %s, %s) ON CONFLICT DO NOTHING",
                     (file.name, file.read_bytes(), now_iso()))
    return {name: len(tables.get(name, [])) for name in ORDER}


def main() -> None:
    """Create the tables with the app's own code, then fill them in one transaction."""
    if len(sys.argv) < 2 or not db.DATABASE_URL:
        raise SystemExit(__doc__)
    db.init_db()
    db.close_pool()
    tables = json.loads(gzip.decompress(Path(sys.argv[1]).read_bytes()))["tables"]
    with psycopg.connect(db.DATABASE_URL) as conn:
        print(restore(conn, tables, Path(sys.argv[2]) if len(sys.argv) > 2 else None))


if __name__ == "__main__":
    main()
