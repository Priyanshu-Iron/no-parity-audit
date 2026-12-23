# No-Parity Audit Lab

**Make the right to say no measurable.** A local FastAPI demo for IRYS Challenge 02, developed as a practical extension of *The Unpaid No* research. Replay a synthetic withdrawal, review anomalous telemetry with a local Isolation Forest, or use the four-check scorecard entirely offline.

## Run locally

Use Python 3.13 in the project root. If the supplied `.venv` is populated, skip installation. Otherwise create it with **one** of these options. Dependencies are in [pyproject.toml](pyproject.toml), including NumPy and scikit-learn. The test extra installs HTTPX.

With uv

```sh
uv venv --python 3.13 .venv
uv pip install --python .venv/bin/python -e '.[test]'
```

With venv and pip

```sh
python3.13 -m venv .venv
.venv/bin/python -m pip install -e '.[test]'
```

Start the app

```sh
.venv/bin/python -m uvicorn no_parity.api:app --host 127.0.0.1 --port 8765 --no-access-log
```

Open http://127.0.0.1:8765 and select **ML triage**. The first request fits the local model. Keep the server on loopback. Only the dashboard, its scripts and stylesheet, the two CSV fixtures and the local API are served. No database, keys or external services are required.

**Offline fallback** — Open `index.html` directly. No installation is needed for the four checks, CSV import, JSON export, print or fee scenario. Replay, ML triage and Python verification require FastAPI. If the API fails while the dashboard is open, the browser keeps its own results and shows an error. Restart the server and retry the action.

### Tests

```sh
node --test
.venv/bin/python -m unittest discover -s tests -v
```

Node 18+ runs the browser calculations and in-memory dashboard tests. The contract test uses the project virtual environment to supply real FastAPI responses without opening a socket. Python checks the model, holdouts, malformed requests, static assets, replay and metric parity with JavaScript.

## Demo walkthrough · 2 minutes 45 seconds

1. **0:00–0:25** · Load the illustrative audit and check with Python. The four independent results are 65%, 1.67×, 93% and 60%.
2. **0:25–0:55** · In **Replay**, set the SLA to 75 and replay the original. Test-03 acknowledges on time but allows a later fetch. In **ML triage**, it leads the queue even below the model threshold.
3. **0:55–1:30** · Inspect test-02. Compare its retries and withdrawal effort with the reference range despite a blocked fetch. Test-04 lacks evidence and remains unscored. Point out both kinds of held-out errors.
4. **1:30–2:00** · Evaluate the prefilled scenario. Clear retries, select **Allowed** and evaluate again. The model abstains while the access rule still fires.
5. **2:00–2:45** · Simulate repair in **Replay**. Blocks rise to 4/5. Inspect test-03’s original result and retest in triage. Check the optional appendix, return to the scorecard and export JSON or print to PDF. The audit still reports 3/5. A blocked fetch cannot verify deletion of earlier copies.

## Replay a synthetic withdrawal

The replay reads [five synthetic cases](sample-events.csv) fresh for every run. It treats `withdrawn_at` as the request time, adds simulated confirmation at +2 seconds and business notification at +3 seconds, then shows recorded acknowledgement and follow-up times in UTC. Acknowledgement latency starts at the request. All five cases stay in both denominators.

1. Select **test-03**. The request at 11:00:00 was acknowledged at 11:01:15, yet access succeeded at 11:02:00. Set the replay SLA to 75 seconds and choose **Replay original**. That acknowledgement is now on time. The fetch is still allowed.
2. Select **test-04** to see a missing acknowledgement and an inconclusive fetch. Unknown outcomes earn no credit for blocking.
3. Choose **Simulate repair & replay**. The simulation counts a fresh blocked test one minute after the original allowed fetch. Triage preserves the original observation alongside the retest. Confirmed blocks rise from 3/5 to 4/5. The unknown case, acknowledgement evidence and sample size stay unchanged. **Replay original** restores the original timeline.
4. Read the separate example retention notice. Its explanation of previously shared copies is independent of future access and cannot verify deletion.

Replay uses its own SLA. It refreshes triage with the five seed cases and leaves the scorecard unchanged. No real consent, customer, provider, fetch, deletion or remediation is involved.

## Anomaly triage

[Model implementation](no_parity/triage.py) · [scikit-learn IsolationForest](https://scikit-learn.org/stable/modules/generated/sklearn.ensemble.IsolationForest.html)

- **Synthetic training** uses 1,500 normal rows with seed `20261201`. Notification delay and additional time to acknowledge use log-normal draws. Retries use a Poisson distribution. Withdrawal steps vary by up to one around 2–6 grant steps. “Normal” describes this generator only.
- **Features** are acknowledgement and business notification seconds from the withdrawal request, retry count and withdrawal ÷ grant steps. Replay adds explicitly invented retry and step counts from `SUPPLEMENT` to the synthetic event times. Test-04 has no invented replacements for its missing measurements. CSV imports and scenario inputs never train the model.
- **Scoring** uses 160 trees, 256 samples per tree and a fixed training-tail choice of 5%. The process caches the fitted model and reference statistics. Higher `-score_samples` means more unusual. A score strictly above `-offset_` (the training 95th percentile, about 0.5842 here) is flagged. The UI rounds for display. Comparisons with training P05, median and P95 are descriptive. They cannot assign exact feature contributions or estimate the probability of misconduct.
- **Review order** puts allowed post-revocation fetches first, followed by model alerts, evidence gaps and routine cases. Within each group, higher scores come first, then unscored cases. A missing model input yields null score and flag. A missing fetch outcome leaves the separate access flag null. Even an unscored or low-scoring case can have a recorded allowed fetch. Only the synthetic fixture and hypothetical input supply outcomes. The app verifies no provider event.
- **Evaluation** uses two independent random streams separate from training. One produces 300 normal rows. The other produces 120 rows in four equal groups. In feature order, the groups add `(+90,0,0,0)`, `(+25,+25,0,0)`, `(0,0,+5,+2)` and `(+180,+45,+7,+3)`. With NumPy 2.5.5 and scikit-learn 1.10.0 the model alone flagged **12/300** normals and missed **16/120** injected cases. Counts are recomputed at fit time. The generator, injection sizes and threshold determine these results. Atypical behaviour can be legitimate and single-feature delays can be missed. These counts say nothing about performance on real providers.

### Local JSON API

Send JSON objects with `Content-Type: application/json`. The schema is at `/openapi.json`. The interactive documentation pages are disabled to avoid loading external assets.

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

The dashboard shows each result, its proposed benchmark and the evidence used. There is no composite score. Select a result to jump to its inputs.

| Check | Calculation | Proposed target | Illustrative audit |
| --- | --- | --- | --- |
| Revenue dependence | Consent-dependent revenue ÷ total consent-management revenue | 0% | ₹65,000 / ₹100,000 = **65%** |
| Withdrawal effort | Median withdrawal steps ÷ median grant steps for matched journeys | ≤1× with no additional mandatory blockers | 5 / 3 = **1.67×** |
| Acknowledgement | Withdrawals acknowledged within the declared SLA ÷ all withdrawals, including unacknowledged ones | ≥95% | 93 / 100 within 60 seconds = **93%** |
| Revocation effectiveness | Confirmed blocked future fetches ÷ all sampled withdrawals, including allowed and unknown outcomes | 100% | 3 / 5 = **60%** |

### How to measure revocation

Define the sample and follow-up interval before reviewing outcomes. Use one planned fetch per withdrawal under the **same consent**, strictly after withdrawal. Record the interval and evidence source in the optional reference field. The illustrative audit uses a separate five-case synthetic test set for check 04. Its 100 withdrawal records for check 03 are represented by aggregate counts.

- **Blocked** requires evidence the attempted fetch was denied because the consent was withdrawn.
- **Allowed** means a later fetch succeeded under the withdrawn consent, even if withdrawal was acknowledged on time.
- **Unknown** covers missing tests, timeouts, unrelated errors and inconclusive responses. An acknowledgement alone cannot establish a block.

For manual entry, supply the sample size and both confirmed counts. Enter zero for a confirmed count with no cases. Unknown equals sample size minus blocked minus allowed. Five unknowns out of five means 0% confirmed blocked, with no confirmed allowed fetches. Missing counts or an empty sample leave the check unassessed. Negative, fractional or inconsistent counts trigger validation. Only complete blocking evidence for every case meets the target.

**Retention disclosure is separate.** Review the notice shown to the user for an explanation of what happens to previously shared data. Choose Yes when explained, No when the reviewed notice omits it, or Unknown when evidence is unavailable. The answer does not change the access percentage or add a fifth score. Neither an acknowledgement, a blocked fetch nor a disclosure proves deletion of data already held.

## Local CSV evidence

Expand **Import a local CSV** in the scorecard. Use plain comma-separated fields without quotes or embedded commas, unique random request IDs and one row per withdrawal. Both formats support 1–100,000 rows and files up to 5 MB. Invalid files leave the previous audit in place.

- [Original acknowledgement CSV](sample-acknowledgements.csv) uses `request_id,ack_seconds`. Set a positive SLA first. Blank seconds mean no recorded acknowledgement. Only check 03 changes.
- [Paired event CSV](sample-events.csv) uses `request_id,withdrawn_at,acknowledged_at,fetch_at,fetch_outcome`. Use UTC timestamps such as `2026-12-01T09:00:00Z` or `2026-12-01T09:00:00.001Z`. Withdrawal time is required. Acknowledgement may be blank or at or after withdrawal. A recorded fetch must be strictly later than withdrawal. Both `blocked` and `allowed` require a fetch time. Use `unknown` or a blank outcome for missing evidence, leaving the fetch time blank if no test occurred. This updates checks 03 and 04 and resets disclosure to Unknown. With no SLA, check 04 still works.

The SLA boundary is inclusive. Median and p95 use nearest rank over acknowledged cases only. Changing the SLA recalculates the on-time count from imported durations until you manually edit an acknowledgement count or latency. Changing the SLA for manual data requires updating its on-time count yourself.

## Privacy and limits

Use only synthetic or anonymous evidence. Never enter personal details, bank statements or private references. CSV parsing and live edits run in the browser. **Check with Python** sends only the aggregate measurements, blocker flag and disclosure choice to the same loopback origin. CSV contents, IDs, entity, reporting period and evidence reference stay in the tab unless you explicitly export or print. Replay sends only its SLA and repair flag. Triage sends only the repair flag and, on explicit evaluation, the five scenario values and selected outcome. The server keeps no submission history. The app uses no browser storage, analytics or third-party API calls. Source links open external sites only when selected.

The app reads supplied outcomes and cannot independently verify their cause or perform a provider fetch. JSON includes audit context, aggregate inputs, results, benchmarks and the separate disclosure assessment. Imported rows and their IDs are excluded. **Include … and model evidence** adds the selected synthetic case only, its model settings, reference values, evaluation and caveats as a separate `syntheticTriage` appendix in JSON and print. The option defaults off and clears when the selection changes, results refresh or a scored scenario is edited. Print preview includes the AA scenario and sources. Disable browser headers and footers before sharing a PDF if they show a local file path.

All metrics are proposed research benchmarks, not statutory requirements, legal advice, or certification. The ₹30–38 scenario uses a hypothetical 11.3 successful seven-month fetches (7B/620M rounded). It cannot establish average earnings, profit or actual DPDP Consent Manager pricing. AAs and DPDP Consent Managers are separate regimes.

## Evidence and assumptions

The [Sahamati implementation circular, 1 Dec 2026](https://sahamati.org.in/wp-content/uploads/2026/12/261201-Economic-Model-Implementation-Circular.pdf) and [economic model FAQ](https://sahamati.org.in/frequently-asked-questions-on-the-economic-model/) inform the simulator. Count one successful data packet per account as one billable fetch. The seven-month band is **₹2.680–₹3.350** for the AA utility and **₹5.880–₹6.550** for the ecosystem total per packet. The calculator multiplies only the AA component by hypothetical volume, excluding tax. All bands retain the 1 Dec 2026 schedule. A January 2027 short-band update could not be independently verified.

The [Sahamati consent guidelines](https://github.com/Sahamati/customer-experience-guidelines/blob/main/consent-guidelines.md) distinguish consent life (permission to access) from data life (retention of previously shared copies). The DPDP Rules below provide regulatory context. The four audit thresholds are research proposals.

- [Sahamati fee schedule](https://sahamati.org.in/schedule-of-fees/)
- [Sahamati December 2026 economic model announcement](https://sahamati.org.in/media-article/account-aggregator-ecosystem-moves-towards-a-sustainable-economic-model-from-december-01-2026/)
- [DPDP Rules 2025](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf), First Schedule, Part B.
- [The Unpaid No — research post](https://www.linkedin.com/feed/update/urn:li:activity:7541144132631642112/)

## Project status

Working open-source prototype, released under the [MIT License](LICENSE). Data is illustrative, not a provider audit.
