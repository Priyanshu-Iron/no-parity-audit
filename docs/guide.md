# No-Parity technical guide

[Dashboard and quick start](../README.md) · [Checks](#four-independent-checks) · [CSV](#local-csv-evidence) · [Blackboard](#synthetic-evidence-for-blackboard) · [API](#json-api) · [Privacy](#privacy-and-limits) · [Sources](#evidence-and-assumptions)

Run all commands from the repository root. Use synthetic, non-sensitive examples only. The public demo is available at [no-parity-audit.onrender.com](https://no-parity-audit.onrender.com/).

## Run locally

Use Python 3.13 in the project root. **Recommended** — sync runtime and test dependencies with uv using the committed [uv.lock](../uv.lock). This creates or updates `.venv`. Local setup, CI and Render run the app from the checkout and skip the editable package build.

```sh
uv sync --locked --python 3.13 --extra test --no-install-project
```

**Unlocked alternative** — venv and pip resolve the ranges in [pyproject.toml](../pyproject.toml) without using `uv.lock`. Dependency versions and model results may differ.

```sh
python3.13 -m venv .venv
.venv/bin/python -m pip install -e '.[test]'
```

Start the app

```sh
.venv/bin/python -m uvicorn no_parity.api:app --host 127.0.0.1 --port 8765 --no-access-log
```

Open [Audit](http://127.0.0.1:8765/#audit) and select **Try sample audit**. Select **Withdrawal effort** to compare five steps with three, then **Revocation** to review the allowed and unknown outcomes. **Replay** and **ML triage** share five synthetic cases that stay independent of your edits. The first triage request fits the local model.

The tabs support browser Back and Forward. A link such as [Acknowledgement](http://127.0.0.1:8765/#speed) opens the editor. Tab changes preserve edits in memory. Reloading starts a fresh session. **Try sample audit** replaces current audit inputs. **Print / PDF** includes all four checks, the fee scenario and methodology. The selected triage case appears only if you opt in.

Keep the server on loopback. Only the dashboard, its scripts and stylesheet, the two CSV fixtures and the local API are served. No database, keys or external services are required.

**Offline fallback** — Open `index.html` directly. No installation is needed for the four checks, CSV import, JSON export, print or fee scenario. Browser receipts require Web Crypto. Replay, ML triage and **Check with Python** require FastAPI. If the API fails while the dashboard is open, the browser keeps its own results and shows an error. Restart the server and retry the action.

## Render Free demo

The [live demo](https://no-parity-audit.onrender.com/) is hosted as a Free Python web service from the main branch. Auto-deploy is configured to run after CI checks pass. To reproduce the deployment, use [render.yaml](../render.yaml) as a [Blueprint](https://render.com/docs/blueprint-spec) or create a single Free Python web service using the same settings. No secrets, database, disk or external API accounts are needed. The service is public and unauthenticated.

- The Blueprint [pins Python](https://render.com/docs/python-version) to 3.13.18. Render [provides uv](https://render.com/docs/uv-version) because the root contains `uv.lock`. The Blueprint sets `UV_VERSION=0.13.7`. Keep [pyproject.toml](../pyproject.toml) and [uv.lock](../uv.lock) together at the service root. The build runs `uv sync --frozen --no-dev --no-install-project`. Uvicorn imports the app from the checkout via `uv run --no-sync` so startup needs no dependency resolution. It binds to `0.0.0.0:$PORT` behind [Render HTTPS](https://render.com/docs/web-services).
- [Free compute](https://render.com/docs/compute-plans) has 512 MB RAM and 0.1 CPU. Use one worker, a concurrency limit of 24 and one thread per numerical library. The first triage loads the scientific libraries and fits one cached synthetic forest. Health, scorecard and replay do not require that fit. Overlapping triage returns 503 with `Retry-After`. Wait briefly and use **Load seed cases** or evaluate again. These limits suit a small demo and provide no per-client quota.
- [Free services sleep after 15 idle minutes](https://render.com/docs/free) and can take about a minute to wake. Let the service sleep normally. No external pings or scheduled jobs are needed. Hosted API calls allow 90 seconds. The scorecard remains usable if a request times out. Check cold-start latency and peak memory on the deployed instance, especially during the first triage.
- Smoke check the public URL with `GET /healthz` (200, `{"status":"ok"}`), then open `/`. Confirm **PUBLIC HTTPS** and the synthetic-only notice. Select **Try sample audit**, check Python agreement, replay a repair and evaluate the prefilled scenario. Use the Network panel to confirm that importing the sample CSV and verifying a downloaded receipt make no requests.

## Tests

```sh
node --test
.venv/bin/python -B -m unittest discover -s tests
```

Node 18+ runs the browser calculations and in-memory dashboard tests. The local and simulated HTTPS dashboard tests use the project virtual environment for real FastAPI responses without a listening socket. Python checks the model, holdouts, malformed requests, static assets, replay and metric parity with JavaScript.

[GitHub Actions](../.github/workflows/ci.yml) runs both suites on push and pull request with read-only repository contents access. It then switches to the Render runtime dependencies for the browser checks. To run those checks locally, leave the server running, use a second shell with Chrome installed and run these commands from the project root.

```sh
npm install --ignore-scripts --no-save --no-package-lock playwright-core@1.62.1
node tests/browser.cjs http://127.0.0.1:8765/
```

Omit the URL to check only the offline dashboard. The checks cover five widths from 320 to 1366 pixels, sample layout, history, retained edits, print visibility and PDF generation. Server mode also checks Python agreement and the selected appendix.

## Local integrity receipts

**Export JSON** hashes the exact UTF-8 download, including its `generatedAt` value and any appendix. **Download receipt** saves only the format, version, SHA-256 algorithm, lowercase hex digest and byte length. Save it before exporting again or resetting. To check an existing pair, select the original export (up to 5 MiB) and receipt (up to 4 KiB) in either order. Both stay in the browser. Even changing whitespace can cause a mismatch.

Keep a trusted copy of the receipt separately. Anyone who replaces both files can make a new matching pair. A match checks integrity only and provides no signature, identity, proof of accuracy or evidence of when the report existed. The optional Python verifier uses only the standard library and exits with 0 for a match, 1 for a mismatch or 2 for invalid input.

```sh
.venv/bin/python -m no_parity.verify no-parity-audit.json no-parity-receipt.json
```

## Synthetic evidence for Blackboard

The event sponsor is [Irys Legal AI (Iqidis)](https://irys.ai/). Its hosted API is waitlisted. The event recommended [irys-stateful-swarms](https://github.com/dl1683/irys-stateful-swarms) and the standalone [`@iqidis/blackboard-mcp` package](https://github.com/dl1683/irys-stateful-swarms/blob/master/packages/blackboard-mcp/SETUP.md). The optional handoff below uses Blackboard’s source-text tool. No-Parity does not call the hosted API, launch an MCP server or write Blackboard state.

Generate the [source document](synthetic-evidence.md) from the checkout with Python 3.13. The second command compares the bytes with the checked-in copy.

```sh
.venv/bin/python -B -m no_parity.evidence
.venv/bin/python -B -m no_parity.evidence | cmp - docs/synthetic-evidence.md
```

The exporter checks the LF-normalized SHA-256 of the bundled synthetic CSV before parsing. It accepts no file arguments and ignores standard input. It uses the replay calculation with a 75-second deadline, quotes the original rows with line numbers and labels the retest as a simulation. The 4/5 timely acknowledgements here come from the five replay cases. The audit’s 93/100 uses separate aggregate inputs. The browser report, receipt, imports and scenario fields never enter this document.

For an optional manual review in a local MCP client that already has Blackboard available, use this repository as the project directory. Keep the review local and synthetic. No API key or account is needed for the exporter.

1. Use `bb_create` for a new withdrawal review, then `bb_add_document` with the complete Markdown as source text. Use only the generated text.
2. Use `bb_add_entries` to cite the **test-03** section and its exact CSV row for the allowed fetch. Record **test-04** as an evidence gap. Keep the simulated retest separate from the observations.
3. Check `bb_get_state` for both citations and the unresolved outcome. Blackboard keeps local project state under `.blackboard/`, which this repository ignores.

The Markdown is a document for review. It has no native Blackboard state or automatic import behavior. Tests check reproducibility and provenance locally and do not require the external package.

## Replay a synthetic withdrawal

The replay reads [five synthetic cases](../sample-events.csv) fresh for every run. It treats `withdrawn_at` as the request time, adds simulated confirmation at +2 seconds and business notification at +3 seconds, then shows recorded acknowledgement and follow-up times in UTC. Acknowledgement latency starts at the request. All five cases stay in both denominators.

1. Select **test-03**. The request at 11:00:00 was acknowledged at 11:01:15, yet access succeeded at 11:02:00. Set the replay SLA to 75 seconds and choose **Replay original**. That acknowledgement is now on time. The fetch is still allowed.
2. Select **test-04** to see a missing acknowledgement and an inconclusive fetch. Unknown outcomes earn no credit for blocking.
3. Choose **Simulate repair & replay**. The simulation counts a fresh blocked test one minute after the original allowed fetch. Triage preserves the original observation alongside the retest. Confirmed blocks rise from 3/5 to 4/5. The unknown case, acknowledgement evidence and sample size stay unchanged. **Replay original** restores the original timeline.
4. Read the separate example retention notice. Its explanation of previously shared copies is independent of future access and cannot verify deletion.

Replay uses its own SLA. It refreshes triage with the five seed cases and leaves the scorecard unchanged. No real consent, customer, provider, fetch, deletion or remediation is involved.

## Anomaly triage

[Model implementation](../no_parity/triage.py) · [scikit-learn IsolationForest](https://scikit-learn.org/stable/modules/generated/sklearn.ensemble.IsolationForest.html)

- **Synthetic training** uses 1,500 normal rows with seed `20261201`. Notification delay and additional time to acknowledge use log-normal draws. Retries use a Poisson distribution. Withdrawal steps vary by up to one around 2–6 grant steps. “Normal” describes this generator only.
- **Features** are acknowledgement and business notification seconds from the withdrawal request, retry count and withdrawal ÷ grant steps. Replay adds explicitly invented retry and step counts from `SUPPLEMENT` to the synthetic event times. Test-04 has no invented replacements for its missing measurements. CSV imports and scenario inputs never train the model.
- **Scoring** uses 160 trees, 256 samples per tree and a fixed training-tail choice of 5%. The process caches the fitted model and reference statistics. Higher `-score_samples` means more unusual. A score strictly above `-offset_` (the training 95th percentile, about 0.5842 here) is flagged. The UI rounds for display. Comparisons with training P05, median and P95 are descriptive. They cannot assign exact feature contributions or estimate the probability of misconduct.
- **Review order** puts allowed post-revocation fetches first, followed by model alerts, evidence gaps and routine cases. Within each group, higher scores come first, then unscored cases. A missing model input yields null score and flag. A missing fetch outcome leaves the separate access flag null. Even an unscored or low-scoring case can have a recorded allowed fetch. Only the synthetic fixture and hypothetical input supply outcomes. The app verifies no provider event.
- **Evaluation** uses two independent random streams separate from training. One produces 300 normal rows. The other produces 120 rows in four equal groups. In feature order, the groups add `(+90,0,0,0)`, `(+25,+25,0,0)`, `(0,0,+5,+2)` and `(+180,+45,+7,+3)`. With NumPy 2.5.5 and scikit-learn 1.10.0 the model alone flagged **12/300** normals and missed **16/120** injected cases. Counts are recomputed at fit time. The generator, injection sizes and threshold determine these results. Atypical behaviour can be legitimate and single-feature delays can be missed. These counts say nothing about performance on real providers.

### JSON API

Send JSON objects with `Content-Type: application/json`. Request bodies over 4 KiB return HTTP 413, including streamed requests. This limit does not affect in-browser file imports. The schema is at `/openapi.json`. The interactive documentation pages are disabled to avoid loading external assets.

| Endpoint | Request | Response |
| --- | --- | --- |
| `POST /api/replay` | `{}` defaults to a 60-second SLA and the original sample. Try `{"sla":75,"repair":true}`. | UTC journeys, acknowledgement counts, speed, revocation, example retention notice and disclosure assessment |
| `POST /api/triage` | `{}` loads seed cases. Optional boolean `repair` and one numeric `scenario` with a fetch outcome. | Sorted cases with observed features, replay evidence, model and rule flags, actions, baseline quantiles, threshold, versions and synthetic evaluation |
| `POST /api/audit` | Optional numeric scorecard fields, boolean `blockers` and `retention` (`yes`, `no`, `unknown` or null). Try `{"withdrawals":5,"blocked":3,"allowed":1}`. | Four entries in `results` and a separate `retentionDisclosure`, matching the browser's result format |

Compare a hypothetical withdrawal against the seed cases

```sh
curl -sS http://127.0.0.1:8765/api/triage -H 'Content-Type: application/json' \
  -d '{"repair":false,"scenario":{"ack_seconds":240,"notification_seconds":55,"retries":8,"grant_steps":3,"withdrawal_steps":12,"fetch_outcome":"blocked"}}'
```

Triage accepts delays from 0 to 604800 seconds and whole counts from 0 to 10000. Grant steps must be positive when supplied. Acknowledgement cannot precede notification. Use `allowed`, `blocked` or `unknown` for a later same-consent fetch. Omitted or null measurements represent missing evidence. Empty `scenario: {}` adds a fully unscored case. Omit the object entirely to request just the seeds.

For the audit, supply finite non-negative JSON numbers, whole counts up to 2⁵³−1 and a positive SLA when specified. Invalid types, bounds and unexpected keys return HTTP 422. Inconsistent combinations such as blocked plus allowed exceeding withdrawals return a metric-level `error` so the other checks remain usable.

## Four independent checks

The dashboard shows each result, its proposed benchmark and the evidence used. There is no composite score. Select a result to open its inputs.

| Check | Calculation | Proposed target | Illustrative audit |
| --- | --- | --- | --- |
| Revenue dependence | Consent-dependent revenue ÷ total consent-management revenue | 0% | ₹65,000 / ₹100,000 = **65%** |
| Withdrawal effort | Median withdrawal steps ÷ median grant steps for matched journeys | ≤1× with no additional mandatory blockers | 5 / 3 = **1.67×** |
| Acknowledgement | Withdrawals acknowledged within the declared SLA ÷ all withdrawals, including unacknowledged ones | ≥95% | 93 / 100 within 60 seconds = **93%** |
| Revocation effectiveness | Confirmed blocked future fetches ÷ all sampled withdrawals, including allowed and unknown outcomes | 100% | 3 / 5 = **60%** |

### How to measure effort and acknowledgement

For effort, pair each grant with one withdrawal for the same purpose, device and user journey. Count mandatory steps on both paths and compute each median over the same complete pairs. Both journey counts must be equal and positive. Equal counts alone cannot verify the pairing. Report exclusions and flag extra withdrawal blockers separately.

For acknowledgement, include every withdrawal in the percentage. Use only acknowledged requests for the optional latency summaries. The median averages the two middle times for even samples. With a strict majority on time, the median must be at or below the SLA. With a strict majority late, it must exceed the SLA. At an even split it can fall on either side or equal the SLA. The nearest-rank p95 is at or below the SLA exactly when at least `ceil(0.95 × acknowledged)` requests were on time. Leave unavailable summaries blank. With zero acknowledgements both must be blank.

### How to measure revocation

Define the sample and follow-up interval before reviewing outcomes. Use one planned fetch per withdrawal under the **same consent**, strictly after withdrawal. Record the interval and evidence source in the optional reference field. The illustrative audit uses a separate five-case synthetic test set for check 04. Its 100 withdrawal records for check 03 are represented by aggregate counts.

- **Blocked** requires evidence the attempted fetch was denied because the consent was withdrawn.
- **Allowed** means a later fetch succeeded under the withdrawn consent, even if withdrawal was acknowledged on time.
- **Unknown** covers missing tests, timeouts, unrelated errors and inconclusive responses. An acknowledgement alone cannot establish a block.

For manual entry, supply the sample size and both confirmed counts. Enter zero for a confirmed count with no cases. Unknown equals sample size minus blocked minus allowed. Five unknowns out of five means 0% confirmed blocked, with no confirmed allowed fetches. Missing counts or an empty sample leave the check unassessed. Negative, fractional or inconsistent counts trigger validation. Only complete blocking evidence for every case meets the target.

**Retention disclosure is separate.** Review the notice shown to the user for an explanation of what happens to previously shared data. Choose Yes when explained, No when the reviewed notice omits it, or Unknown when evidence is unavailable. The answer does not change the access percentage or add a fifth score. Neither an acknowledgement, a blocked fetch nor a disclosure proves deletion of data already held.

## Local CSV evidence

Open **Import CSV** in the scorecard. Use plain comma-separated fields without quotes or embedded commas, unique random request IDs and one row per withdrawal. Both formats support 1–100,000 rows and files up to 5 MB. Invalid files leave the previous audit in place.

- [Original acknowledgement CSV](../sample-acknowledgements.csv) uses `request_id,ack_seconds`. Set a positive SLA first. Blank seconds mean no recorded acknowledgement. Only check 03 changes.
- [Paired event CSV](../sample-events.csv) uses `request_id,withdrawn_at,acknowledged_at,fetch_at,fetch_outcome`. Use UTC timestamps such as `2026-12-01T09:00:00Z` or `2026-12-01T09:00:00.001Z`. Withdrawal time is required. Acknowledgement may be blank or at or after withdrawal. A recorded fetch must be strictly later than withdrawal. Both `blocked` and `allowed` require a fetch time. Use `unknown` or a blank outcome for missing evidence, leaving the fetch time blank if no test occurred. This updates checks 03 and 04 and resets disclosure to Unknown. With no SLA, check 04 still works.

The SLA boundary is inclusive. Changing the SLA recalculates the on-time count from imported durations until you manually edit an acknowledgement count or latency. Changing the SLA for manual data requires updating its on-time count yourself.

## Privacy and limits

**Public HTTPS** uses the hosted backend at the same origin. Use synthetic, non-sensitive examples only. **Loopback** uses the local server at `localhost`, `127.0.0.1` or `[::1]`. Direct file access and non-loopback HTTP keep the calculator in browser-only mode. Never enter personal details, bank statements or private references.

| Action | Sent to FastAPI in either server mode |
| --- | --- |
| Edit, import CSV, export, print or verify a receipt | Nothing. Raw CSV rows, request IDs, entity, period, evidence reference, report and receipt files and digest stay in the browser unless you save or share them yourself. |
| Check with Python | Scorecard aggregates, including CSV-derived counts and timings, blocker flag and retention choice |
| Replay | SLA and repair flag. The page starts with the default synthetic replay. |
| ML triage | Repair flag on initial load and refresh. **Evaluate scenario** also sends five synthetic numbers or blanks and the selected fetch outcome. |

The app stores no submissions, logs no request bodies and uses no browser storage, analytics or third-party API calls. The Blueprint disables Uvicorn access logs. The hosting platform can still process connection metadata. Source links open external sites only when selected.

The app reads supplied outcomes and cannot independently verify their cause or perform a provider fetch. JSON includes audit context, aggregate inputs, results, benchmarks and the separate disclosure assessment. Imported rows and their IDs are excluded. **Include … and model evidence** adds the selected synthetic case only, its model settings, reference values, evaluation and caveats as a separate `syntheticTriage` appendix in JSON and print. The option defaults off and clears when the selection changes, results refresh or a scored scenario is edited. Print preview includes the AA scenario and sources. Disable browser headers and footers before sharing a PDF if they show a local file path.

All metrics are proposed research benchmarks, not statutory requirements, legal advice, or certification. The ₹30–38 scenario uses a hypothetical 11.3 successful seven-month fetches (7B/620M rounded). It cannot establish average earnings, profit or actual DPDP Consent Manager pricing. AAs and DPDP Consent Managers are separate regimes.

## Evidence and assumptions

The simulator uses the [Sahamati implementation circular, 1 Dec 2026](https://sahamati.org.in/wp-content/uploads/2026/12/261201-Economic-Model-Implementation-Circular.pdf) and [economic model FAQ](https://sahamati.org.in/frequently-asked-questions-on-the-economic-model/). Count one successful data packet per account as one billable fetch. The seven-month band is **₹2.680–₹3.350** for the AA utility and **₹5.880–₹6.550** for the ecosystem total per packet. The calculator multiplies only the AA component by hypothetical volume, excluding tax.

The [Sahamati circular dated 22 Dec 2026](https://sahamati.org.in/wp-content/uploads/2026/12/261221-Economic-Model-Update-Circular.pdf) announces changes to the Deposit FI types fee matrix **effective 1 Jan 2027**. The 1-day DPU band will cover 1–2 days and the 2–5-day band will cover 3–5 days. The seven-month band and all corresponding fee values remain unchanged. The simulator retains the **1 Dec 2026** schedule for every band.

The [Sahamati consent guidelines](https://github.com/Sahamati/customer-experience-guidelines/blob/main/consent-guidelines.md) distinguish consent life (permission to access) from data life (retention of previously shared copies). The DPDP Rules below provide regulatory context. The four audit thresholds are research proposals.

- [Sahamati fee schedule](https://sahamati.org.in/schedule-of-fees/)
- [Sahamati December 2026 economic model announcement](https://sahamati.org.in/media-article/account-aggregator-ecosystem-moves-towards-a-sustainable-economic-model-from-december-01-2026/)
- [DPDP Rules 2025](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf), First Schedule, Part B.
- [The Unpaid No — research post](https://www.linkedin.com/feed/update/urn:li:activity:7541144132631642112/)

## Who could use it

Consent designers could compare matched paths to pinpoint extra withdrawal steps. Regulators could ask for evidence behind a reported block rate, including how many follow-up tests were inconclusive. Businesses could use the replay to investigate cases where a prompt acknowledgement was followed by a successful fetch.

**Proposed pilot** — Start with one consent flow in a test environment. Run paired journeys with synthetic accounts, log each event in UTC and schedule one follow-up fetch per withdrawal. Have the design and engineering teams review failures together, change the flow and repeat the same cases. Compare mandatory steps, on-time acknowledgements, allowed fetches and unresolved outcomes before and after.

Two public comments on [The Unpaid No](https://www.linkedin.com/feed/update/urn:li:activity:7541144132631642112/) highlighted the need for timestamped event logs and a clear distinction between stopping future access and retaining previously shared data. This is qualitative feedback only. It establishes neither customer validation nor a partnership.

## Project status

Working open-source prototype, released under the [MIT License](../LICENSE). All examples use synthetic data.
