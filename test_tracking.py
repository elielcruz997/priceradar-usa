import sqlite3
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import tracking
from tracking import Tracker


def offer(cents=12000, minute=0, **extra):
    when = datetime(2026, 1, 1, tzinfo=timezone.utc) + timedelta(minutes=minute)
    result = {
        "provider": "demo",
        "id": "sony-xm5",
        "title": "Sample Sony headphones",
        "price_cents": cents,
        "observed_at": when.isoformat(),
        "trackable": True,
    }
    result.update(extra)
    return result


class TrackerTest(unittest.TestCase):
    def setUp(self):
        directory = TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "nested" / "tracker.sqlite3"
        self.tracker = Tracker(self.path)

    def test_scoped_permissions(self):
        self.tracker.add(offer(provider="authorized"), 10000)
        for provider in ("best_buy", "bestbuy", "ebay", "unknown"):
            with self.subTest(provider=provider), self.assertRaises(ValueError):
                self.tracker.add(offer(provider=provider), 10000)
        with self.assertRaises(ValueError):
            self.tracker.add(offer(trackable=False), 10000)
        for provider in ("bestbuy", "ebay"):
            with self.subTest(provider=provider), self.assertRaises(ValueError):
                Tracker(self.path, allowed_providers=(provider,))
        demo_only = Tracker(self.path, allowed_providers=("demo",))
        self.assertEqual(demo_only.list(), [])
        with self.assertRaises(ValueError):
            demo_only.add(offer(provider="authorized"), 10000)

    def test_validation(self):
        for cents in (True, "100", 100.5, 0, -1, 10_000_001):
            with self.subTest(cents=cents), self.assertRaises(ValueError):
                self.tracker.add(offer(), cents)
        for extra in (
            {"observed_at": "bad"},
            {"observed_at": "2026-01-01"},
            {"observed_at": "2026-01-01T00:00:00"},
            {"title": "has\nnewline"},
            {"id": ""},
            {"price_cents": False},
            {"trackable": 1},
        ):
            with self.subTest(extra=extra), self.assertRaises(ValueError):
                self.tracker.add(offer(**extra), 10000)
        self.assertEqual(self.tracker.list(), [])

    def test_crossing_rearms_and_survives_restart(self):
        created = self.tracker.add(offer(), 10000)
        self.assertIsNone(created["alert_at"])
        self.assertEqual(created["history"][0]["price_cents"], 12000)
        self.assertEqual(self.tracker.poll(lambda *_: offer(10000, 1)), 1)
        matched = Tracker(self.path).list()[0]
        self.assertEqual(matched["alert_at"], matched["updated_at"])
        self.tracker.poll(lambda *_: offer(9900, 2))
        self.assertEqual(self.tracker.list()[0]["alert_at"], matched["alert_at"])
        self.tracker.poll(lambda *_: offer(15000, 3))
        self.assertEqual(self.tracker.list()[0]["alert_at"], matched["alert_at"])
        self.tracker.poll(lambda *_: offer(9500, 4))
        current = self.tracker.list()[0]
        self.assertGreater(current["alert_at"], matched["alert_at"])
        self.assertEqual([x["price_cents"] for x in current["history"]],
                         [12000, 10000, 9900, 15000, 9500])

    def test_initialize_below_target_and_retarget_without_alert(self):
        original = self.tracker.add(offer(), 15000)
        self.assertIsNone(original["alert_at"])
        current = self.tracker.add(offer(9500, 1), 10000)
        self.assertEqual(current["id"], original["id"])
        self.assertEqual(current["target_cents"], 10000)
        self.assertEqual(current["latest_cents"], 9500)
        self.assertIsNone(current["alert_at"])

    def test_duplicates_stale_and_unchanged_prices(self):
        self.tracker.add(offer(), 10000)
        self.assertEqual(self.tracker.poll(lambda *_: offer(9999, 0)), 0)
        self.assertEqual(self.tracker.poll(lambda *_: offer(9999, -1)), 0)
        self.assertEqual(self.tracker.poll(lambda *_: offer(12000, 1)), 1)
        current = self.tracker.list()[0]
        self.assertGreater(current["updated_at"], current["history"][0]["observed_at"])
        self.assertIsNone(current["alert_at"])
        self.assertEqual(len(current["history"]), 1)

    def test_invalid_or_failed_refresh_does_not_block_others(self):
        for key in ("failure", "wrong", "gone", "ok"):
            self.tracker.add(offer(id=key), 10000)

        def refresh(provider, key):
            self.assertEqual(provider, "demo")
            if key == "failure":
                raise RuntimeError("request failed")
            if key == "wrong":
                return offer(9000, 1, id="ok")
            if key == "gone":
                return None
            return offer(9000, 1, id="ok")

        self.assertEqual(self.tracker.poll(refresh), 1)
        results = {row["offer_id"]: row for row in self.tracker.list()}
        self.assertIsNotNone(results["ok"]["alert_at"])
        for identity in ("failure", "wrong", "gone"):
            self.assertIsNone(results[identity]["alert_at"])

    def test_removal_cascades_and_id_is_not_reused(self):
        saved = self.tracker.add(offer(), 10000)
        self.assertTrue(self.tracker.remove(saved["id"]))
        self.assertFalse(self.tracker.remove(saved["id"]))
        self.assertEqual(self.tracker.list(), [])
        with closing(sqlite3.connect(self.path)) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM history").fetchone()[0], 0)
        new = self.tracker.add(offer(), 10000)
        self.assertGreater(new["id"], saved["id"])
        with self.assertRaises(ValueError):
            self.tracker.remove(True)

    def test_track_and_history_limits(self):
        with patch.object(tracking, "_MAX_TRACKS", 1), patch.object(tracking, "_MAX_POINTS", 3):
            self.tracker.add(offer(), 10000)
            with self.assertRaises(ValueError):
                self.tracker.add(offer(id="different"), 10000)
            for minute in range(1, 7):
                self.tracker.poll(lambda *_: offer(12000 - minute, minute))
            prices = [point["price_cents"] for point in self.tracker.list()[0]["history"]]
            self.assertEqual(prices, [11996, 11995, 11994])


if __name__ == "__main__":
    unittest.main()
