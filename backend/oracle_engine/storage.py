"""SQLite persistence placeholder for future metric history."""

import sqlite3
from pathlib import Path


class OracleStorage:
    def __init__(self, path: Path):
        self.path = path
        self.path.parent.mkdir(parents=True, exist_ok=True)

    def connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.path)
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS metric_samples (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                ts TEXT NOT NULL,
                metric_id TEXT NOT NULL,
                slot INTEGER NOT NULL,
                value REAL NOT NULL,
                source TEXT,
                quality REAL
            )
            """
        )
        return conn

    def insert_sample(
        self,
        ts: str,
        metric_id: str,
        slot: int,
        value: float,
        source: str,
        quality: float,
    ) -> None:
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO metric_samples (ts, metric_id, slot, value, source, quality)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (ts, metric_id, slot, value, source, quality),
            )
            conn.commit()
