import unittest
from unittest.mock import patch

import numpy as np
from fastapi.testclient import TestClient
from sklearn.ensemble import IsolationForest

from no_parity.api import app
from no_parity.triage import BASELINE_SIZE, FEATURES, SEED, detector, samples


TYPICAL = dict(ack_seconds=20, notification_seconds=3, retries=0,
               grant_steps=3, withdrawal_steps=3, fetch_outcome="blocked")
EXTREME = dict(TYPICAL, ack_seconds=240, notification_seconds=55, retries=8, withdrawal_steps=12)


class ModelTests(unittest.TestCase):
    def test_independent_normal_training_and_reproducible_evaluation(self):
        train, clean, unusual = samples(SEED)
        for split, repeated in zip((train, clean, unusual), samples(SEED)):
            np.testing.assert_array_equal(split, repeated)
        self.assertEqual(train.shape, (BASELINE_SIZE, 4))
        self.assertFalse(set(map(tuple, train)) & set(map(tuple, np.vstack([clean, unusual]))))
        self.assertTrue(np.all(unusual[:30, 0] > 90))
        self.assertTrue(np.all(unusual[30:60, 1] > 25))
        self.assertTrue(np.all(unusual[60:, 2] >= 5))
        model = detector()
        self.assertIsInstance(model.forest, IsolationForest)
        self.assertEqual(model.method["seed"], SEED)
        self.assertEqual(model.method["baseline_size"], len(train))
        # Fit independently on normals alone to detect leakage or threshold drift.
        fresh = IsolationForest(**model.forest.get_params()).fit(train)
        np.testing.assert_array_equal(fresh.score_samples(clean), model.forest.score_samples(clean))
        self.assertAlmostEqual(model.method["threshold"], np.quantile(-fresh.score_samples(train), .95))
        for key, column in zip(FEATURES, train.T):
            ref = model.method["reference"][key]
            np.testing.assert_allclose([ref["p05"], ref["median"], ref["p95"]],
                                       np.quantile(column, [.05, .5, .95]))
        ev = model.method["evaluation"]
        self.assertEqual((ev["normal"], ev["injected"]), (len(clean), len(unusual)))
        self.assertEqual(ev["false_alerts"], int(sum(fresh.predict(clean) == -1)))
        self.assertEqual(ev["missed_injected"], int(sum(fresh.predict(unusual) == 1)))
        self.assertGreater(ev["missed_injected"], 0)
        self.assertLess(ev["missed_injected"], len(unusual))


class TriageTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def run_cases(self, **options):
        with patch("socket.socket.connect", side_effect=AssertionError("unexpected network access")):
            response = self.client.post("/api/triage", json=options)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def scenario(self, **inputs):
        data = self.run_cases(scenario=inputs)
        return next(case for case in data["cases"] if case["id"] == "scenario")

    def test_queue_order_threshold_and_repair(self):
        original = self.run_cases()
        self.assertEqual(original, self.run_cases())
        cases = original["cases"]
        self.assertEqual([c["id"] for c in cases], ["test-03", "test-02", "test-04", "test-01", "test-05"])
        allowed, flagged, gap = cases[:3]
        self.assertIs(allowed["post_revocation_allowed"], True)
        self.assertIs(allowed["flagged"], False)
        self.assertEqual(allowed["observed"]["ack_seconds"], 75)
        self.assertEqual(allowed["observed"]["notification_seconds"], 3)
        self.assertIs(flagged["flagged"], True)
        self.assertIsNone(gap["observed"]["ack_seconds"])
        self.assertIsNone(gap["score"])
        self.assertIsNone(gap["flagged"])
        self.assertIsNone(gap["post_revocation_allowed"])
        for case in cases:
            if case["score"] is not None:
                self.assertEqual(case["flagged"], case["score"] > original["model"]["threshold"])
        fixed = self.run_cases(repair=True)
        self.assertEqual(fixed["cases"][0], flagged)
        by_id = {case["id"]: case for case in fixed["cases"]}
        self.assertEqual(by_id["test-04"], gap)
        self.assertEqual(by_id["test-03"]["score"], allowed["score"])
        self.assertIs(by_id["test-03"]["post_revocation_allowed"], False)
        self.assertEqual(by_id["test-03"]["replay"], {
            "revoked_at": "2026-12-01T11:00:02Z", "original_fetch_at": "2026-12-01T11:02:00Z",
            "original_outcome": "allowed", "retest_at": "2026-12-01T11:03:00Z",
        })
        self.assertEqual(original, self.run_cases())

    def test_ranking_and_independent_fetch_rule(self):
        typical = self.scenario(**TYPICAL)
        unusual = self.scenario(**EXTREME)
        self.assertFalse(typical["flagged"])
        self.assertTrue(unusual["flagged"])
        self.assertGreater(unusual["score"], typical["score"])
        self.assertEqual(unusual["observed"]["effort_ratio"], 4)
        self.assertEqual(self.run_cases(scenario=EXTREME)["cases"][1], unusual)
        allowed = self.scenario(**(TYPICAL | {"fetch_outcome": "allowed"}))
        self.assertEqual(allowed["score"], typical["score"])
        self.assertEqual(allowed["priority"], "Investigate")
        self.assertEqual(self.scenario(**(TYPICAL | {"fetch_outcome": None}))["priority"], "Collect evidence")

    def test_missing_never_imputed_and_real_zero_preserved(self):
        for field in TYPICAL.keys() - {"fetch_outcome"}:
            with self.subTest(field=field):
                case = self.scenario(**(TYPICAL | {field: None, "fetch_outcome": "allowed"}))
                self.assertEqual(case["priority"], "Investigate")
                self.assertIsNone(case["score"])
                self.assertIsNone(case["flagged"])
                self.assertIsNone(case["inputs"][field])
        self.assertTrue(all(v is None for v in self.scenario()["observed"].values()))
        zeros = self.scenario(ack_seconds=0, notification_seconds=0, retries=0,
                              grant_steps=1, withdrawal_steps=0)
        self.assertEqual(list(zeros["observed"].values()), [0] * 4)
        self.assertIsNotNone(zeros["score"])
        self.assertIsNone(zeros["post_revocation_allowed"])

    def test_strict_validation_and_asset_serving(self):
        self.assertEqual(self.client.get("/triage.js").status_code, 200)
        self.assertEqual(self.client.get("/no_parity/triage.py").status_code, 404)
        self.assertIn("/api/triage", self.client.get("/openapi.json").json()["paths"])
        for scenario in ([], "private", {"grant_steps": 0}, {"retries": -1}, {"withdrawal_steps": 2.5},
                         {"retries": 10001}, {"ack_seconds": True}, {"notification_seconds": "1"},
                         {"ack_seconds": 604801}, {"ack_seconds": 1, "notification_seconds": 3},
                         {"fetch_outcome": "private"}, {"email": "private"}):
            with self.subTest(scenario=scenario):
                response = self.client.post("/api/triage", json={"scenario": scenario})
                self.assertEqual(response.status_code, 422)
                self.assertNotIn("private", response.text)
        for payload in ('{"repair": 1}', '{"seed": 0}', '{"scenario":{"ack_seconds":1e999}}',
                        '{"scenario":{"notification_seconds":NaN}}', '{'):
            response = self.client.post("/api/triage", content=payload, headers={"Content-Type": "application/json"})
            self.assertEqual(response.status_code, 422)
