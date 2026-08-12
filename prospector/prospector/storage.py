"""SQLite persistence.

One table, keyed by the lead fingerprint, so re-running the same search never
duplicates a lead and never silently discards edits you made in the dashboard.
"""

from __future__ import annotations

import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

from .models import Lead, PipelineStage, WebStatus

SCHEMA = """
CREATE TABLE IF NOT EXISTS leads (
    fingerprint   TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    source        TEXT,
    source_id     TEXT,
    phone         TEXT,
    email         TEXT,
    owner_name    TEXT,
    street        TEXT,
    city          TEXT,
    state         TEXT,
    postal_code   TEXT,
    country       TEXT,
    listed_url    TEXT,
    web_status    TEXT,
    web_note      TEXT,
    social_links  TEXT,
    categories    TEXT,
    rating        REAL,
    review_count  INTEGER,
    years_in_business INTEGER,
    hours         TEXT,
    latitude      REAL,
    longitude     REAL,
    stage         TEXT,
    site_path     TEXT,
    site_url      TEXT,
    notes         TEXT,
    found_at      TEXT,
    raw           TEXT,
    heat          INTEGER DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_leads_stage  ON leads(stage);
CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(web_status);
CREATE INDEX IF NOT EXISTS idx_leads_heat   ON leads(heat DESC);

CREATE TABLE IF NOT EXISTS searches (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    category  TEXT,
    location  TEXT,
    sources   TEXT,
    found     INTEGER,
    prospects INTEGER,
    ran_at    TEXT
);
"""

# Fields the dashboard owns. A re-scrape refreshes business facts but must
# never stomp your pipeline state or a site you already built.
_USER_OWNED = ("stage", "notes", "site_path", "site_url", "email", "owner_name")


class Store:
    def __init__(self, db_path: Path):
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        with self._conn() as conn:
            conn.executescript(SCHEMA)

    @contextmanager
    def _conn(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.db_path, timeout=15)
        conn.row_factory = sqlite3.Row
        try:
            conn.execute("PRAGMA journal_mode=WAL")
            yield conn
            conn.commit()
        finally:
            conn.close()

    # ------------------------------------------------------------------
    def upsert(self, lead: Lead) -> bool:
        """Insert or refresh a lead. Returns True when it is new.

        User-owned columns are preserved on an update so a re-run of the same
        search does not wipe the note you wrote or unmark a lead you sold.
        """
        row = lead.to_row()
        row["fingerprint"] = lead.fingerprint
        row["heat"] = lead.heat

        with self._conn() as conn:
            existing = conn.execute(
                "SELECT * FROM leads WHERE fingerprint = ?", (lead.fingerprint,)
            ).fetchone()

            if existing is None:
                cols = ", ".join(row)
                marks = ", ".join("?" for _ in row)
                conn.execute(f"INSERT INTO leads ({cols}) VALUES ({marks})", list(row.values()))
                return True

            for key in _USER_OWNED:
                prior = existing[key]
                if prior not in (None, "", "new"):
                    row[key] = prior
            # Never downgrade a filled contact field to an empty one.
            for key in ("phone", "email", "owner_name", "street", "city", "state", "postal_code"):
                if not row.get(key) and existing[key]:
                    row[key] = existing[key]

            assignments = ", ".join(f"{k} = ?" for k in row)
            conn.execute(
                f"UPDATE leads SET {assignments} WHERE fingerprint = ?",
                [*row.values(), lead.fingerprint],
            )
            return False

    def upsert_many(self, leads: list[Lead]) -> tuple[int, int]:
        new = sum(1 for lead in leads if self.upsert(lead))
        return new, len(leads) - new

    # ------------------------------------------------------------------
    def get(self, fingerprint: str) -> Lead | None:
        with self._conn() as conn:
            row = conn.execute(
                "SELECT * FROM leads WHERE fingerprint = ?", (fingerprint,)
            ).fetchone()
        return Lead.from_row(dict(row)) if row else None

    def list_leads(
        self,
        *,
        prospects_only: bool = True,
        stage: str | None = None,
        status: str | None = None,
        city: str | None = None,
        search: str | None = None,
        limit: int = 500,
    ) -> list[Lead]:
        clauses: list[str] = []
        params: list[object] = []

        if prospects_only:
            keep = [s.value for s in WebStatus if s.is_prospect]
            clauses.append(f"web_status IN ({','.join('?' for _ in keep)})")
            params.extend(keep)
        if stage:
            clauses.append("stage = ?")
            params.append(stage)
        if status:
            clauses.append("web_status = ?")
            params.append(status)
        if city:
            clauses.append("LOWER(city) = ?")
            params.append(city.lower())
        if search:
            clauses.append("(LOWER(name) LIKE ? OR phone LIKE ?)")
            needle = f"%{search.lower()}%"
            params.extend([needle, f"%{search}%"])

        where = f"WHERE {' AND '.join(clauses)}" if clauses else ""
        with self._conn() as conn:
            rows = conn.execute(
                f"SELECT * FROM leads {where} ORDER BY heat DESC, review_count DESC LIMIT ?",
                [*params, limit],
            ).fetchall()
        return [Lead.from_row(dict(r)) for r in rows]

    def update_fields(self, fingerprint: str, **fields: object) -> None:
        allowed = {"stage", "notes", "site_path", "site_url", "email", "owner_name"}
        clean = {k: v for k, v in fields.items() if k in allowed}
        if not clean:
            return
        assignments = ", ".join(f"{k} = ?" for k in clean)
        with self._conn() as conn:
            conn.execute(
                f"UPDATE leads SET {assignments} WHERE fingerprint = ?",
                [*clean.values(), fingerprint],
            )

    def delete(self, fingerprint: str) -> None:
        with self._conn() as conn:
            conn.execute("DELETE FROM leads WHERE fingerprint = ?", (fingerprint,))

    # ------------------------------------------------------------------
    def stats(self) -> dict[str, object]:
        prospect_values = [s.value for s in WebStatus if s.is_prospect]
        marks = ",".join("?" for _ in prospect_values)
        with self._conn() as conn:
            total = conn.execute("SELECT COUNT(*) c FROM leads").fetchone()["c"]
            prospects = conn.execute(
                f"SELECT COUNT(*) c FROM leads WHERE web_status IN ({marks})", prospect_values
            ).fetchone()["c"]
            by_stage = {
                r["stage"]: r["c"]
                for r in conn.execute("SELECT stage, COUNT(*) c FROM leads GROUP BY stage")
            }
            by_status = {
                r["web_status"]: r["c"]
                for r in conn.execute("SELECT web_status, COUNT(*) c FROM leads GROUP BY web_status")
            }
            cities = [
                r["city"]
                for r in conn.execute(
                    "SELECT city, COUNT(*) c FROM leads WHERE city != '' "
                    "GROUP BY city ORDER BY c DESC LIMIT 25"
                )
            ]
        sold = by_stage.get(PipelineStage.SOLD.value, 0)
        return {
            "total": total,
            "prospects": prospects,
            "by_stage": by_stage,
            "by_status": by_status,
            "cities": cities,
            "sold": sold,
        }

    def log_search(
        self, category: str, location: str, sources: str, found: int, prospects: int
    ) -> None:
        from datetime import datetime, timezone

        with self._conn() as conn:
            conn.execute(
                "INSERT INTO searches (category, location, sources, found, prospects, ran_at) "
                "VALUES (?, ?, ?, ?, ?, ?)",
                (
                    category,
                    location,
                    sources,
                    found,
                    prospects,
                    datetime.now(timezone.utc).isoformat(),
                ),
            )

    def recent_searches(self, limit: int = 10) -> list[dict[str, object]]:
        with self._conn() as conn:
            rows = conn.execute(
                "SELECT * FROM searches ORDER BY id DESC LIMIT ?", (limit,)
            ).fetchall()
        return [dict(r) for r in rows]
