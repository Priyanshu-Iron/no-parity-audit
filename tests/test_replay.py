from dataclasses import replace
from datetime import timedelta
from pathlib import Path
import unittest

from no_parity.replay import load_seed, replay


class ReplayTests(unittest.TestCase):
    def setUp(self):
        self.seed = load_seed(Path(__file__).resolve().parents[1] / "sample-events.csv")

    def test_acked_then_allowed_and_inclusive_sla(self):
        case = self.seed[2]
        self.assertLess(case.requested_at, case.revoked_at)
        self.assertLess(case.revoked_at, case.notified_at)
        self.assertLess(case.notified_at, case.acknowledged_at)
        self.assertLess(case.acknowledged_at, case.fetch_at)
        self.assertEqual(case.fetch_outcome, "allowed")
        data = replay(self.seed, 60)
        self.assertEqual((data["acked"], data["ontime"]), (4, 3))
        self.assertEqual((data["speed"]["p50"], data["speed"]["p95"]), (20, 75))
        self.assertEqual(replay(self.seed, 59.999)["ontime"], 2)
        longer = replay(self.seed, 75)
        self.assertEqual(longer["ontime"], 4)
        self.assertEqual(data["revocation"], longer["revocation"])

    def test_missing_ack_independent_of_fetch_evidence(self):
        blocked = replace(self.seed[0], acknowledged_at=None)
        unknown = replace(self.seed[3], fetch_at=None)
        data = replay([blocked, unknown], 60, repair=True)
        self.assertEqual(data["speed"]["value"], 0)
        self.assertIsNone(data["speed"]["p50"])
        self.assertEqual(data["revocation"]["blocked"], 1)
        self.assertEqual(data["revocation"]["unknown"], 1)
        self.assertEqual(data["revocation"]["value"], 50)

    def test_impossible_event_order_and_outcomes(self):
        case = self.seed[0]
        for change in (
            {"requested_at": case.notified_at}, {"revoked_at": case.acknowledged_at},
            {"acknowledged_at": case.revoked_at}, {"fetch_at": case.acknowledged_at},
            {"fetch_at": case.revoked_at}, {"fetch_at": None}, {"fetch_outcome": "timeout"},
            {"notified_at": case.notified_at.replace(tzinfo=None)},
        ):
            with self.subTest(change=change), self.assertRaises(ValueError):
                replace(case, **change)

    def test_repair_is_repeatable_and_preserves_other_evidence(self):
        original = replay(self.seed, 60)
        repaired = replay(self.seed, 60, repair=True)
        self.assertEqual(original, replay(self.seed, 60))
        self.assertEqual(repaired, replay(self.seed, 60, repair=True))
        self.assertEqual(original["revocation"]["value"], 60)
        self.assertEqual(repaired["revocation"]["value"], 80)
        self.assertEqual(repaired["revocation"]["state"], "fail")
        self.assertEqual(repaired["revocation"]["allowed"], 0)
        self.assertEqual(repaired["revocation"]["unknown"], 1)
        self.assertEqual(repaired["journeys"][2].fetch_at, self.seed[2].fetch_at + timedelta(minutes=1))
        self.assertEqual(repaired["journeys"][3], self.seed[3])
        for key in ("speed", "retentionNotice", "retentionDisclosure"):
            self.assertEqual(original[key], repaired[key])
