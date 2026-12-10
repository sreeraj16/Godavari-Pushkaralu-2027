"""
Bounded offline SQLite event buffer for SANGAM Edge CV service.
- Enforces max queue depth with drop-oldest-non-critical policy.
- Preserves UUID event_id for idempotent cloud sync on reconnect.
"""
import json
import os
import sqlite3
import time
from typing import Any, Dict, List

import httpx


class BoundedEventBuffer:
    def __init__(self, db_path: str = "edge_buffer.sqlite3", max_items: int = 500):
        self.db_path = db_path
        self.max_items = max_items
        self._init_db()

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(self.db_path)

    def _init_db(self) -> None:
        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS buffered_events (
                    event_id TEXT PRIMARY KEY,
                    severity TEXT NOT NULL,
                    payload_json TEXT NOT NULL,
                    created_at REAL NOT NULL
                )
                """
            )
            conn.commit()

    def count(self) -> int:
        with self._connect() as conn:
            row = conn.execute("SELECT COUNT(*) FROM buffered_events").fetchone()
            return int(row[0]) if row else 0

    def enqueue(self, event: Dict[str, Any]) -> None:
        severity = str(event.get("severity", "medium")).lower()
        with self._connect() as conn:
            current = conn.execute("SELECT COUNT(*) FROM buffered_events").fetchone()[0]
            if current >= self.max_items:
                # Drop oldest non-critical first
                non_crit = conn.execute(
                    "SELECT event_id FROM buffered_events WHERE severity NOT IN ('critical', 'high') ORDER BY created_at ASC LIMIT 1"
                ).fetchone()
                if non_crit:
                    conn.execute("DELETE FROM buffered_events WHERE event_id = ?", (non_crit[0],))
                else:
                    oldest = conn.execute(
                        "SELECT event_id FROM buffered_events ORDER BY created_at ASC LIMIT 1"
                    ).fetchone()
                    if oldest:
                        conn.execute("DELETE FROM buffered_events WHERE event_id = ?", (oldest[0],))
            conn.execute(
                "INSERT OR IGNORE INTO buffered_events (event_id, severity, payload_json, created_at) VALUES (?, ?, ?, ?)",
                (event["event_id"], severity, json.dumps(event), time.time()),
            )
            conn.commit()

    def list_pending(self, limit: int = 50) -> List[Dict[str, Any]]:
        with self._connect() as conn:
            rows = conn.execute(
                "SELECT payload_json FROM buffered_events ORDER BY created_at ASC LIMIT ?",
                (limit,),
            ).fetchall()
        return [json.loads(r[0]) for r in rows]

    def remove(self, event_ids: List[str]) -> None:
        if not event_ids:
            return
        with self._connect() as conn:
            conn.executemany("DELETE FROM buffered_events WHERE event_id = ?", [(eid,) for eid in event_ids])
            conn.commit()


def post_events_with_buffer(
    events: List[Dict[str, Any]],
    buffer: BoundedEventBuffer,
    edge_api_url: str | None = None,
    edge_device_key: str | None = None,
) -> Dict[str, Any]:
    api_url = edge_api_url or os.getenv("EDGE_API_URL", "http://localhost:8787/api/edge/ingest")
    device_key = edge_device_key or os.getenv("EDGE_DEVICE_KEY", "sangam-edge-dev-key-2027")

    for ev in events:
        buffer.enqueue(ev)

    pending = buffer.list_pending(limit=50)
    if not pending:
        return {"ok": True, "synced": 0, "buffered": 0}

    try:
        resp = httpx.post(
            api_url,
            json={"events": pending},
            headers={"x-edge-device-key": device_key, "Content-Type": "application/json"},
            timeout=5.0,
        )
        if resp.status_code == 200:
            synced_ids = [ev["event_id"] for ev in pending]
            buffer.remove(synced_ids)
            return {"ok": True, "synced": len(synced_ids), "buffered": buffer.count()}
        return {"ok": False, "error": f"HTTP {resp.status_code}", "buffered": buffer.count()}
    except Exception as exc:
        return {"ok": False, "error": str(exc), "buffered": buffer.count()}
