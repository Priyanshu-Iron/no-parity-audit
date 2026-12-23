from pathlib import Path
import tomllib
import unittest

from fastapi.testclient import TestClient

from no_parity.api import ASSETS, app


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def test_only_dashboard_files_are_served(self):
        page = self.client.get("/").text
        self.assertIn("replay.js", page)
        self.assertIn("triage.js", page)
        self.assertIn("receipts.js", page)
        root = Path(__file__).resolve().parents[1]
        project = tomllib.loads((root / "pyproject.toml").read_text())
        included = project["tool"]["hatch"]["build"]["targets"]["wheel"]["force-include"]
        self.assertEqual(included, {name: f"no_parity/static/{name}" for name in ASSETS})
        for asset in ("index.html", "audit.js", "app.js", "receipts.js", "replay.js", "triage.js", "styles.css",
                      "sample-events.csv", "sample-acknowledgements.csv"):
            with self.subTest(asset=asset):
                response = self.client.get("/" + asset)
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.content, (root / asset).read_bytes())
        for path in ("/README.md", "/.env", "/.git/config", "/no_parity/api.py", "/app.test.js",
                     "/pyproject.toml", "/%2e%2e%2fREADME.md", "/docs", "/redoc"):
            with self.subTest(path=path):
                self.assertEqual(self.client.get(path).status_code, 404)

    def test_audit_and_missing_evidence(self):
        response = self.client.post("/api/audit", json={
            "total": 100000, "dependent": 65000, "grant": 3, "withdraw": 5,
            "grantN": 20, "withdrawN": 20, "sla": 60, "requests": 100, "ontime": 93,
            "acked": 100, "withdrawals": 5, "blocked": 3, "allowed": 1, "retention": "no",
        })
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual({k: v["value"] for k, v in data["results"].items()},
                         {"revenue": 65, "effort": 5/3, "speed": 93, "revocation": 60})
        self.assertEqual(data["retentionDisclosure"]["state"], "unexplained")
        self.assertIsNone(data["results"]["speed"]["p50"])
        blank = self.client.post("/api/audit", json={}).json()
        self.assertTrue(all(m["state"] == "none" for m in blank["results"].values()))
        self.assertEqual(blank["retentionDisclosure"]["state"], "unknown")

    def test_inconsistent_measurements_are_metric_errors(self):
        result = self.client.post("/api/audit", json={
            "total": 10, "dependent": 0, "requests": 10, "acked": 1, "ontime": 2,
            "sla": 30, "withdrawals": 2, "blocked": 3,
        }).json()["results"]
        self.assertEqual(result["revenue"]["state"], "pass")
        self.assertEqual(result["speed"]["state"], "error")
        self.assertEqual(result["revocation"]["state"], "error")

    def test_validation_does_not_echo_input_values(self):
        for body in ({"blocked": -1}, {"acked": True}, {"requests": "2"}, {"grantN": 1.5},
                     {"withdrawals": 2**53}, {"sla": 0}, {"retention": "maybe"}, {"entity": "private"}):
            with self.subTest(body=body):
                response = self.client.post("/api/audit", json=body)
                self.assertEqual(response.status_code, 422)
                self.assertNotIn("private", response.text)
        for body in ({"repair": 1}, {"sla": -10}, {"journeys": []}):
            self.assertEqual(self.client.post("/api/replay", json=body).status_code, 422)
        response = self.client.post("/api/audit", content='{"total":1e999}',
                                    headers={"Content-Type": "application/json"})
        self.assertEqual(response.status_code, 422)

    def test_replay_is_stateless(self):
        original = self.client.post("/api/replay", json={}).json()
        self.assertEqual(original["journeys"][2]["acknowledged_at"], "2026-12-01T11:01:15Z")
        self.assertEqual(original["journeys"][2]["fetch_outcome"], "allowed")
        self.assertEqual(original["revocation"]["unknown"], 1)
        fixed = self.client.post("/api/replay", json={"sla": 75, "repair": True}).json()
        self.assertEqual(fixed["ontime"], 4)
        self.assertEqual(fixed["revocation"]["blocked"], 4)
        self.assertEqual(fixed["journeys"][2]["fetch_outcome"], "blocked")
        self.assertEqual(self.client.post("/api/replay", json={}).json(), original)
