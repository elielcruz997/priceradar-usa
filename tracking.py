"""Private, local price history and target alerts for permitted data sources."""

from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path
import sqlite3

_MAX_PRICE_CENTS = 10_000_000  # $100,000
_MAX_TRACKS = 100
_MAX_POINTS = 180
_TRACKABLE_PROVIDERS = frozenset({"demo", "authorized"})
_SCHEMA = """
CREATE TABLE IF NOT EXISTS tracks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    provider TEXT NOT NULL,
    offer_id TEXT NOT NULL,
    title TEXT NOT NULL,
    target_cents INTEGER NOT NULL,
    latest_cents INTEGER NOT NULL,
    updated_at TEXT NOT NULL,
    alert_at TEXT,
    UNIQUE (provider, offer_id)
);
CREATE TABLE IF NOT EXISTS history (
    track_id INTEGER NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
    observed_at TEXT NOT NULL,
    price_cents INTEGER NOT NULL,
    PRIMARY KEY (track_id, observed_at)
);
"""


def _price(value):
    if type(value) is not int or not 1 <= value <= _MAX_PRICE_CENTS:
        raise ValueError("Price must be an integer number of cents between 1 and 10000000.")
    return value


def _text(value, label, maximum):
    if (not isinstance(value, str) or not value.strip() or len(value) > maximum
            or any(ord(char) < 32 or ord(char) == 127 for char in value)):
        raise ValueError(f"Invalid {label}.")
    return value.strip()


def _timestamp(value):
    value = _text(value, "observation time", 48)
    try:
        when = datetime.fromisoformat(value.replace("Z", "+00:00"))
        if when.tzinfo is None:
            raise ValueError("Missing timezone")
        return when.astimezone(timezone.utc).isoformat(timespec="microseconds").replace("+00:00", "Z")
    except (ValueError, OverflowError) as error:
        raise ValueError("Observation time must be ISO 8601 with a time zone.") from error


class Tracker:
    """Track single offers. Other sources must be explicitly permitted by the application."""

    def __init__(self, path, *, allowed_providers=_TRACKABLE_PROVIDERS):
        self.allowed_providers = frozenset(allowed_providers)
        if not self.allowed_providers <= _TRACKABLE_PROVIDERS:
            raise ValueError("Invalid tracking-provider configuration.")
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with closing(self._connect()) as db, db:
            db.executescript(_SCHEMA)

    def _connect(self):
        db = sqlite3.connect(self.path, timeout=5)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys = ON")
        return db

    def _offer(self, offer):
        if not isinstance(offer, dict) or offer.get("trackable") is not True:
            raise ValueError("Tracking is not available for this offer.")
        provider = _text(offer.get("provider"), "provider", 32)
        if provider not in self.allowed_providers:
            raise ValueError("Tracking is not available from this provider.")
        return (
            provider,
            _text(offer.get("id"), "offer ID", 160),
            _text(offer.get("title"), "title", 300),
            _price(offer.get("price_cents")),
            _timestamp(offer.get("observed_at")),
        )

    @staticmethod
    def _row(db, row):
        result = dict(row)
        result["history"] = [
            dict(point)
            for point in db.execute(
                "SELECT observed_at, price_cents FROM history WHERE track_id=? ORDER BY observed_at",
                (row["id"],),
            )
        ]
        return result

    @staticmethod
    def _append_point(db, track_id, observed_at, cents):
        db.execute(
            "INSERT INTO history(track_id, observed_at, price_cents) VALUES(?,?,?)",
            (track_id, observed_at, cents),
        )
        db.execute(
            """DELETE FROM history WHERE track_id=? AND observed_at IN (
                 SELECT observed_at FROM history WHERE track_id=?
                 ORDER BY observed_at DESC LIMIT -1 OFFSET ?
               )""",
            (track_id, track_id, _MAX_POINTS),
        )

    def add(self, offer, target_cents):
        """Start tracking or change the alert target for an existing offer.

        The initial price is a baseline, not a price-drop alert.
        """
        provider, offer_id, title, cents, observed_at = self._offer(offer)
        target = _price(target_cents)
        with closing(self._connect()) as db, db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute(
                "SELECT * FROM tracks WHERE provider=? AND offer_id=?", (provider, offer_id)
            ).fetchone()
            if row:
                if target != row["target_cents"]:
                    db.execute("UPDATE tracks SET target_cents=?, alert_at=NULL WHERE id=?",
                               (target, row["id"]))
                self._apply(db, row["id"], provider, offer_id, title, cents, observed_at,
                            fire_alert=target == row["target_cents"])
                track_id = row["id"]
            else:
                if db.execute("SELECT COUNT(*) FROM tracks").fetchone()[0] >= _MAX_TRACKS:
                    raise ValueError(f"Watch up to {_MAX_TRACKS} offers.")
                cursor = db.execute(
                    """INSERT INTO tracks(provider,offer_id,title,target_cents,latest_cents,updated_at)
                       VALUES(?,?,?,?,?,?)""",
                    (provider, offer_id, title, target, cents, observed_at),
                )
                track_id = cursor.lastrowid
                self._append_point(db, track_id, observed_at, cents)
            return self._row(db, db.execute("SELECT * FROM tracks WHERE id=?", (track_id,)).fetchone())

    def list(self):
        """Return persisted targets and chronological price history."""
        with closing(self._connect()) as db, db:
            db.execute("BEGIN")
            return [
                self._row(db, row)
                for row in db.execute("SELECT * FROM tracks ORDER BY id DESC")
                if row["provider"] in self.allowed_providers
            ]

    def remove(self, track_id):
        """Remove a target and its history; report whether anything was removed."""
        if type(track_id) is not int or not 1 <= track_id < 2**63:
            raise ValueError("Invalid track ID.")
        with closing(self._connect()) as db, db:
            return db.execute("DELETE FROM tracks WHERE id=?", (track_id,)).rowcount == 1

    def _apply(self, db, track_id, provider, offer_id, title, cents, observed_at, *, fire_alert=True):
        row = db.execute("SELECT * FROM tracks WHERE id=?", (track_id,)).fetchone()
        if (row is None or row["provider"] != provider or row["offer_id"] != offer_id
                or observed_at <= row["updated_at"]):
            return False
        alert_at = row["alert_at"]
        if fire_alert and row["latest_cents"] > row["target_cents"] >= cents:
            alert_at = observed_at
        # The last alert remains visible, including after price goes back up.
        db.execute(
            "UPDATE tracks SET title=?, latest_cents=?, updated_at=?, alert_at=? WHERE id=?",
            (title, cents, observed_at, alert_at, track_id),
        )
        if cents != row["latest_cents"]:
            self._append_point(db, track_id, observed_at, cents)
        return True

    def poll(self, refresh):
        """Refresh watched offers in isolation, returning the number of newer samples applied."""
        with closing(self._connect()) as db:
            targets = db.execute("SELECT id, provider, offer_id FROM tracks").fetchall()
        updated = 0
        for row in targets:
            if row["provider"] not in self.allowed_providers:
                continue
            try:
                fresh = self._offer(refresh(row["provider"], row["offer_id"]))
            except Exception:
                # A failed/missing provider response must not block other watches or expose secrets.
                continue
            with closing(self._connect()) as db, db:
                db.execute("BEGIN IMMEDIATE")
                updated += self._apply(db, row["id"], *fresh)
        return updated
