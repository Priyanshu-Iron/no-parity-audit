"""Exercise the deployed ASGI entry point with synthetic inputs."""

import asyncio
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from no_parity.api import app

JSON = {"Content-Type": "application/json"}


class PolicyTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def test_headers_cover_dashboard_errors_and_early_rejection(self):
        for response in [
            self.client.get("/"),
            self.client.get("/app.js"),
            self.client.get("/nonexistent"),
            self.client.post("/api/audit", json={}),
            self.client.post("/api/audit", content=b"x" * 4097, headers=JSON),
        ]:
            headers = response.headers
            self.assertEqual(headers["referrer-policy"], "no-referrer")
            self.assertEqual(headers["x-content-type-options"], "nosniff")
            self.assertEqual(headers["cross-origin-resource-policy"], "same-origin")
            self.assertNotIn("access-control-allow-origin", headers)
            csp = headers["content-security-policy"]
            self.assertIn("frame-ancestors 'none'", csp)
            self.assertIn("connect-src 'self'", csp)
            self.assertNotIn("unsafe", csp)
            if response.request.url.path.startswith("/api/"):
                self.assertEqual(headers["cache-control"], "no-store")

    def test_browser_origins_including_tls_termination(self):
        for origin in ["http://testserver", "https://testserver", "null", "https://other"]:
            response = self.client.post("/api/audit", headers={"Origin": origin}, json={})
            self.assertEqual(response.status_code, 200 if origin.endswith("://testserver") else 403)
        for site in ["same-site", "cross-site"]:
            response = self.client.post("/api/triage", headers={"Sec-Fetch-Site": site}, json={})
            self.assertEqual(response.status_code, 403)

    def test_invalid_json_and_duplicate_keys_never_echo(self):
        for body, status in [
            (b'{"secret":', 422),
            (b'{"secret":"\xff"}', 400),
            (b'{"total":1,"total":2}', 422),
            (b'{"scenario":{"secret":1,"secret":2}}', 422),
            (b'{"total":NaN}', 422),
        ]:
            path = "/api/triage" if b"scenario" in body else "/api/audit"
            response = self.client.post(path, content=body, headers=JSON)
            self.assertEqual(response.status_code, status)
            self.assertNotIn("secret", response.text)
        wrong = self.client.post("/api/audit", content="{}", headers={"Content-Type": "text/plain"})
        self.assertEqual(wrong.status_code, 422)

    def test_missing_directory_and_symlink_assets(self):
        with TemporaryDirectory() as root, patch("no_parity.api.PUBLIC", Path(root)):
            (Path(root) / "audit.js").mkdir()
            (Path(root) / "app.js").symlink_to(Path(__file__).resolve())
            for path in ["/", "/audit.js", "/app.js"]:
                self.assertEqual(self.client.get(path).status_code, 404)


class StreamTests(unittest.IsolatedAsyncioTestCase):
    async def test_stalled_and_underdeclared_uploads(self):
        async def stalled():
            yield b"{"
            await asyncio.sleep(1)
            yield b"}"

        async def excess():
            yield b"{}"
            yield b" " * 4095
            self.fail("read past limit")

        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            with patch("no_parity.http_policy.BODY_TIMEOUT", 0.01):
                result = await client.post("/api/audit", content=stalled(), headers=JSON)
                self.assertEqual(result.status_code, 408)
            headers = {**JSON, "Content-Length": "2"}
            result = await client.post("/api/audit", content=excess(), headers=headers)
            self.assertEqual(result.status_code, 413)
            self.assertEqual((await client.get("/healthz")).status_code, 200)
