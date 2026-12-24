# Architecture and security review

This is a public, stateless teaching demo. Use synthetic inputs only. The scorecard, anomaly flags and receipts provide no compliance or identity assurance.

## Data flow

- `index.html` loads local assets. `app.js` owns navigation, inputs and reports. `audit.js` computes metrics and parses the two simple CSV formats. Import allows 5 MiB and 100,000 records. Previously a separator-heavy file could allocate millions of entries before validation. Splitting now stops one entry beyond each limit so overflow is rejected.
- Edits, imports, print, export and `receipts.js` run in the tab. Dynamic labels use text nodes. Receipts compare SHA-256 and length against exact file bytes (5 MiB export, 4 KiB receipt). Anyone able to replace both files can produce a match. Downloads and printouts can contain entered context.
- `replay.js` owns the shared POST helper. Loopback and HTTPS load synthetic replay and triage on startup. Verification explicitly sends aggregates, blocker and retention settings. `triage.js` sends scenario fields only on evaluation. Requests omit credentials and refuse redirects. Files, row IDs and report context stay local. File and remote HTTP modes disable the API. File mode has no server headers.
- `no_parity/api.py` maps strict inputs to `metrics.py`, `replay.py` and `triage.py`. Replay reads the bundled seed. A single cached detector trains on seeded synthetic observations. The case appendix is opt-in. The asset allowlist matches wheel contents and rejects missing files, directories and symlinks. The checkout and package directory must be trusted.

## HTTP boundary and limits

`no_parity/http_policy.py` adds a 10-second body read deadline (408) and rejects duplicate JSON names (422) instead of silently accepting the last value. FastAPI counts declared and streamed bytes (4 KiB, 413). Validation returns locations and types without values or extra key names. Invalid encoding can yield 400. The proxy and Uvicorn handle HTTP framing before ASGI.

CSP allows local scripts, styles, images and connections. Framing, base URLs and form submission are disabled. API responses request no storage. Browser POSTs with foreign origins or cross-site/sibling-site fetch metadata receive 403. Same-host HTTPS origins work behind TLS termination. There is no CORS grant. Clients can omit or forge browser headers. These checks provide no authentication.

[Render terminates TLS and redirects HTTP](https://render.com/docs/tls). Keep loopback HTTP for development. The app trusts no client-supplied forwarding header to select a redirect. Uvicorn access logging stays disabled. Avoid data in URLs. Provider metadata, proxy errors and server diagnostics remain outside application redaction.

Render Free keeps one worker, concurrency 24 and one thread per configured numeric library. Overlapping triage returns 503 with Retry-After. Slow headers, repeated valid requests, cold-start memory and platform saturation remain risks. The body deadline starts after headers and excludes inference. There is no distributed rate limit. Keep deployment gated on successful CI as described in the [deployment guide](guide.md#render-free-demo).

## Dependency review

The Python runtime and tests use `uv.lock`. Browser tests use `tests/package-lock.json` with integrity verification and scripts disabled. CI pins [uv](https://pypi.org/project/uv/0.13.7/) and [Ruff](https://pypi.org/project/ruff/0.17.8/) separately. Chrome, the runner and manual wheel build tools are outside these locks.

Installed metadata includes MIT (FastAPI, Pydantic), BSD-3-Clause (Uvicorn, Starlette, scikit-learn), PSF (typing extensions), Apache-2.0 (OpenTelemetry API and Playwright Core) and MPL-2.0 (test dependency certifi). Inspect NumPy and SciPy wheel notices and bundled libraries before redistribution. No telemetry exporter is configured.

The locked FastAPI 0.168.4 and Starlette 1.11.2 are outside the affected ranges in the [JSON CSRF advisory](https://github.com/fastapi/fastapi/security/advisories/GHSA-8h2j-cgx8-6xv7) and [FileResponse range advisory](https://github.com/Kludex/starlette/security/advisories/GHSA-7f5h-v6xp-fcq8). On 2026-12-24, pip-audit 2.10.1 reported no known vulnerabilities for the exported locked runtime and test requirements, and npm audit reported zero known vulnerabilities for the browser test lockfile. These results cover known package advisories at scan time, not undisclosed flaws, the operating system, Chrome, or a complete license clearance. CI checks both dependency sets on each push and pull request. Starlette warns that TestClient support for httpx is deprecated. Retest the client transition separately.

## Local checks

Use Python 3.13, Node 20+ and Chrome from the project root. CI runs on all pushes and pull requests. Formatting is scoped to the new HTTP module and tests to avoid rewriting unrelated code.

```sh
uv sync --locked --extra test --no-install-project
uv pip check
uv export --locked --extra test --no-emit-project --no-hashes -o /tmp/no-parity-audit-requirements.txt
uvx pip-audit@2.10.1 --no-deps --disable-pip -r /tmp/no-parity-audit-requirements.txt
uvx ruff@0.17.8 check --select E9,F no_parity tests
uvx ruff@0.17.8 format --check --line-length 100 no_parity/http_policy.py tests/test_http_policy.py
for file in *.js tests/*.cjs; do node --check "$file" || exit 1; done
git diff --check
node --test
.venv/bin/python -B -m unittest discover -s tests
npm ci --prefix tests --ignore-scripts --no-audit --no-fund
npm audit --prefix tests --audit-level=moderate
.venv/bin/python -m uvicorn no_parity.api:app --host 127.0.0.1 --port 8765 --no-access-log
```

In a second shell run `node tests/browser.cjs http://127.0.0.1:8765/`. It covers file and loopback navigation, print, policy violations and external requests at five widths, plus server verification and replay/triage wrapping on loopback.
