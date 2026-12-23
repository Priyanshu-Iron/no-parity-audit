import json
from pathlib import Path
import shutil
import subprocess
import unittest

from no_parity import metrics


# (requests, on time, acknowledged, median, p95) at an inclusive 60-second SLA.
SPEED_CASES = [
    ((100, 100, 100, 120, 180), "error"),
    ((100, 93, 100, 24, 120), "fail"),
    ((100, 100, 100, 60, 60), "pass"),
    ((100, 100, 100, 61, None), "error"),
    ((100, 100, 100, None, 61), "error"),
    ((100, 0, 100, 60, None), "error"),
    ((100, 0, 100, None, 60), "error"),
    ((100, 0, 100, 61, 90), "fail"),
    ((100, 0, 0, None, None), "fail"),
    ((100, 0, 0, None, 0), "error"),
    ((100, 50, 99, 61, None), "error"),
    ((100, 49, 99, 60, None), "error"),
    ((100, 50, 100, 45, 90), "fail"),
    ((100, 50, 100, 60, None), "fail"),
    ((100, 50, 100, 75, 90), "fail"),
    ((100, 19, 20, None, 60), "fail"),
    ((100, 19, 20, None, 61), "error"),
    ((21, 19, 21, None, 60), "error"),
    ((21, 19, 21, None, 61), "fail"),
    ((21, 20, 21, None, 60), "pass"),
    ((100, 95, 100, None, None), "pass"),
    ((100, 95, None, 120, 180), "none"),
]


class MetricTests(unittest.TestCase):
    def test_acknowledged_population_bounds(self):
        for args, state in SPEED_CASES:
            with self.subTest(args=args):
                result = metrics.speed(60, *args)
                self.assertEqual(result["state"], state)
                if state in ("pass", "fail"):
                    self.assertEqual((result["p50"], result["p95"]), args[-2:])

    def test_paired_journeys(self):
        self.assertEqual(metrics.effort(3, 3, 20, 19)["state"], "error")
        self.assertEqual(metrics.effort(3, 3, 0, 1)["state"], "error")
        self.assertEqual(metrics.effort(3, 3, 0, 0)["state"], "none")
        self.assertEqual(metrics.effort(3, 3, 20, None)["state"], "none")

    def test_targets_and_denominators(self):
        self.assertEqual(metrics.revenue(100000, 65000)["value"], 65)
        self.assertEqual(metrics.effort(3, 3, 20, 20, True)["state"], "fail")
        self.assertEqual(metrics.speed(60, 20, 19, 19)["state"], "pass")
        self.assertEqual(metrics.speed(60, 21, 19, 19)["state"], "fail")
        mixed = metrics.revocation(5, 3, 1)
        self.assertEqual((mixed["value"], mixed["unknown"], mixed["state"]), (60, 1, "fail"))
        self.assertEqual(metrics.revocation(100000, 99999, 0)["state"], "fail")
        self.assertEqual(metrics.revocation(1, 1, 0)["state"], "pass")
        self.assertEqual(metrics.retention_disclosure(None)["state"], "unknown")

    def test_missing_evidence(self):
        for result in (
            metrics.revenue(None, 1), metrics.revenue(0, 0), metrics.effort(0, 3, 1, 1),
            metrics.speed(None, 10, 9, 10), metrics.speed(30, 0, 0, 0),
            metrics.revocation(0, 0, 0), metrics.revocation(5, 5, None),
        ):
            self.assertEqual((result["state"], result["value"]), ("none", None))
        self.assertEqual(metrics.revocation(5, 0, 0)["unknown"], 5)
        self.assertEqual(metrics.revocation(5, 0, 0)["value"], 0)

    def test_bad_evidence(self):
        for result in (
            metrics.revenue(5, 6), metrics.revenue(float("inf"), 3),
            metrics.effort(1, 1, .5, 4), metrics.speed(0, None, None, None),
            metrics.speed(30, 5, 4, 3), metrics.speed(30, 5, 0, 0, 0),
            metrics.speed(30, 5, 4, 4, 2, 1), metrics.revocation(2, 2, 1),
            metrics.revocation(3, 4, None), metrics.revocation(3, -1, 0),
            metrics.revocation(2**53, 0, 0),
        ):
            self.assertEqual(result["state"], "error")

    @unittest.skipUnless(shutil.which("node"), "Node needed for cross-language comparison")
    def test_js_parity(self):
        cases = {
            "revenue": [[10, 0], [3, 1], [0, 0], [None, 0], [1, 2], [0.3, 0.1]],
            "effort": [[3, 5, 20, 20], [3, 3, 1, 1], [3, 3, 1, 1, True],
                       [3, 3, 20, 19], [3, 3, 0, 0], [1, 2, None, 0], [2, 3, 0, 2],
                       [-1, 0, 1, 1], [1e-300, 1e300, 1, 1]],
            "speed": [[60, *args] for args, _ in SPEED_CASES] + [
                      [60, 20, 19, 19, 5, 59],
                      [60, 0, 0, 0], [60, 10, 0, 0], [0, None, None, None],
                      [60, 1, 1, 0], [60, 2, 1, 2, 5, 1], [None, 1, 0, 0], [60, 5, 0, 0, 0]],
            "revocation": [[0, 0, 0], [4, None, 0], [4, 3, 1], [4, 2, 0], [3, 3, 0],
                           [3, 0, 0], [3, 2, 2], [1, 2, None], [2**53, 0, 0], [100000, 99999, 0]],
            "retentionDisclosure": [["yes"], ["no"], [None], ["unknown"]],
            "percentile": [[[5, 60, 75, 20], .5], [[5, 60, 75, 20], .95], [[], .5]],
        }
        script = """
          const audit = require('./audit.js');
          const cases = JSON.parse(require('node:fs').readFileSync(0, 'utf8'));
          for (const [name, rows] of Object.entries(cases))
            cases[name] = rows.map(args => audit[name](...args));
          console.log(JSON.stringify(cases));
        """
        output = subprocess.check_output(
            ["node", "-e", script], cwd=Path(__file__).resolve().parents[1],
            input=json.dumps(cases), text=True,
        )
        expected = json.loads(output)
        for name, rows in cases.items():
            function = metrics.retention_disclosure if name == "retentionDisclosure" else getattr(metrics, name)
            with self.subTest(name=name):
                self.assertEqual([function(*args) for args in rows], expected[name])
