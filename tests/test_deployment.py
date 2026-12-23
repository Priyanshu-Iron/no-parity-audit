"""Public API boundaries, including requests without a Content-Length."""

from concurrent.futures import ThreadPoolExecutor
from threading import Event
import unittest
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from no_parity.api import app
from no_parity.triage import triage


class DeploymentTests(unittest.IsolatedAsyncioTestCase):
    async def test_body_limit_counts_streamed_bytes_before_validation(self):
        async def stream():
            yield b'{"ignored":"'
            yield b'x' * 3000
            yield b'y' * 1200
            self.fail("Server kept reading after exceeding 4 KiB")

        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                     base_url="https://demo.example") as client:
            for path in ("/api/audit", "/api/replay", "/api/triage"):
                for body in (b"{}" + b" " * 4095, stream()):
                    with self.subTest(path=path, streamed=not isinstance(body, bytes)):
                        result = await client.post(path, content=body,
                                                   headers={"Content-Type": "application/json"})
                        self.assertEqual(result.status_code, 413)
            result = await client.post("/api/audit", content=b"{}" + b" " * 4094,
                                       headers={"Content-Type": "application/json"})
            self.assertEqual(result.status_code, 200)

    def test_rejected_keys_and_values_stay_out_of_responses(self):
        with TestClient(app) as client:
            response = client.post("/api/triage", json={"scenario": {"demo-key": "demo-value"}})
            self.assertEqual(response.status_code, 422)
            self.assertNotIn("demo-", response.text)

    def test_busy_triage_does_not_queue_or_block_health_and_audit(self):
        entered, release = Event(), Event()

        def hold(*args):
            entered.set()
            self.assertTrue(release.wait(timeout=10))
            return triage(*args)

        with TestClient(app) as client, ThreadPoolExecutor(1) as pool:
            with patch("no_parity.api.triage", side_effect=hold):
                first = pool.submit(client.post, "/api/triage", json={})
                try:
                    self.assertTrue(entered.wait(timeout=5))
                    busy = client.post("/api/triage", json={})
                    self.assertEqual(busy.status_code, 503)
                    self.assertGreater(int(busy.headers["Retry-After"]), 0)
                    self.assertEqual(client.get("/healthz").json(), {"status": "ok"})
                    self.assertEqual(client.post("/api/audit", json={}).status_code, 200)
                finally:
                    release.set()
                self.assertEqual(first.result().status_code, 200)
            self.assertEqual(client.post("/api/triage", json={}).status_code, 200)
