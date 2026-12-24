![No-Parity Audit Lab — test-03 was acknowledged at 75 seconds and allowed a fetch at 120 seconds](docs/hero.svg)

# No-Parity Audit Lab

**Is saying no as easy as saying yes? Does withdrawing consent stop future access?** No-Parity compares the steps to grant and withdraw consent, measures financial incentives and checks acknowledgements against later access attempts. In the sample, one request is acknowledged at 75 seconds and a fetch still succeeds at 120 seconds.

Built for [Irys Legal AI (Iqidis)](https://irys.ai/) Challenge 02 as an extension of [The Unpaid No](https://www.linkedin.com/feed/update/urn:li:activity:7541144132631642112/). The hosted Irys API is waitlisted. The dashboard works independently. The optional [Blackboard walkthrough](docs/guide.md#synthetic-evidence-for-blackboard) uses a reproducible [synthetic evidence document](docs/synthetic-evidence.md).

[**Launch live demo ↗**](https://no-parity-audit.onrender.com/) · [Technical guide](docs/guide.md) · [Architecture and security](docs/security.md) · [Render Free setup](docs/guide.md#render-free-demo) · [CI](https://github.com/Priyanshu-Iron/no-parity-audit/actions/workflows/ci.yml) · [MIT](LICENSE)

The hosted demo runs on Render Free. It may take a minute to wake after inactivity. Use the bundled synthetic data and choose **Try sample audit** to begin.

> Use **synthetic, non-sensitive data only**, including CSVs and free text. No provider is contacted. These proposed research benchmarks cannot certify compliance or verify deletion.

## Run in two commands

From the repository root with Python 3.13 and uv installed, use the [locked dependencies](uv.lock).

```sh
uv sync --locked --python 3.13 --extra test --no-install-project
.venv/bin/python -m uvicorn no_parity.api:app --host 127.0.0.1 --port 8765 --no-access-log
```

Open [the dashboard](http://127.0.0.1:8765/#audit) and choose **Try sample audit**. No keys, database or third-party services are needed. The first triage request fits the model on the local server.

**Offline** — Open `index.html` directly for the four checks, CSV, JSON, print and economics. Receipt hashing needs Web Crypto. Replay, ML and Python verification need the server. [Alternative setup and Render notes](docs/guide.md#run-locally)

## Explore the dashboard

| View | What to try |
| --- | --- |
| **Audit** | Select any of four independent results to edit its evidence. Compare browser and Python calculations, export JSON, print the full report or verify a receipt. |
| **Replay** | Follow five UTC timelines. Change the acknowledgement deadline, then simulate a new fetch after repair. |
| **ML triage** | Compare a hard access rule with an Isolation Forest. Inspect feature ranges, missing data and held-out errors. |
| **Economics** | Vary successful fetches, period and volume tier to explore the Account Aggregator utility fee. |
| **Methodology** (Methods on mobile) | Check the proposed targets, sampling assumptions and primary sources. |

## Three-minute demo

1. Choose **Try sample audit**. Revenue dependence is **65%**, withdrawal effort **1.67×**, on-time acknowledgement **93%** and confirmed blocks **60%**. Choose **Check with Python**. Each result stands alone.
2. **Replay test-03.** Set the SLA to **75** seconds and replay the original. The acknowledgement meets the deadline. A fetch succeeds 45 seconds later under the same consent.
3. **Open ML triage.** The access rule puts test-03 first despite its low anomaly score. Inspect test-02’s retries and effort, then test-04’s missing evidence. Review both kinds of model error.
4. Open **Evaluate a scenario** and run the prefilled example. Clear retries, select **Allowed** and evaluate again. The model leaves the case unscored while the access rule still fires.
5. **Simulate repair in Replay.** Confirmed blocks rise from **3/5 to 4/5**. Inspect test-03’s retest in triage, include its optional appendix and return to Audit. The original audit still shows **3/5**. Blocking a future fetch says nothing conclusive about previously shared copies.
6. **Take the evidence with you.** Print to PDF or export JSON. Under **Integrity receipt**, download the receipt and select both files to check for a byte match. Keep a trusted receipt separately. A match cannot establish authorship, time or accuracy.

## Data flow and limits

- [Browser calculator](audit.js) handles [acknowledgements](sample-acknowledgements.csv) and [paired events](sample-events.csv) locally. Files, IDs, context and SHA-256 receipts stay in the browser. Python verification sends aggregates, the blocker flag and retention choice.
- [FastAPI](no_parity/api.py) serves the dashboard and three stateless POST endpoints. Replay and triage start with synthetic settings. Evaluating a scenario sends its measurements and outcome. HTTPS hosting would send these inputs to the same-origin server. [Privacy and limits](docs/guide.md#privacy-and-limits) · [API examples](docs/guide.md#json-api)
- [Isolation Forest](no_parity/triage.py) trains on 1,500 generated cases. The locked example flags 12/300 held-out normals and misses 16/120 injected anomalies. Neither figure predicts real-world performance. [Model and evaluation](docs/guide.md#anomaly-triage)
- The fee example uses [Sahamati’s 1 Dec 2026 schedule](https://sahamati.org.in/wp-content/uploads/2026/12/261201-Economic-Model-Implementation-Circular.pdf). The [22 Dec update](https://sahamati.org.in/wp-content/uploads/2026/12/261221-Economic-Model-Update-Circular.pdf) changes two short bands from 1 Jan 2027. The seven-month example is hypothetical AA utility revenue before tax. It cannot establish profit or DPDP Consent Manager pricing. [Sources and assumptions](docs/guide.md#evidence-and-assumptions)

[Measurement rules](docs/guide.md#four-independent-checks) · [CSV formats](docs/guide.md#local-csv-evidence) · [Receipt CLI](docs/guide.md#local-integrity-receipts) · [Pilot proposal](docs/guide.md#who-could-use-it)

## Test

Use Node 18+ and the project virtual environment above. Run both suites from the repository root so the cross-language tests can find both runtimes. [CI and Chrome checks](docs/guide.md#tests) also cover print layout and navigation.

```sh
node --test
.venv/bin/python -B -m unittest discover -s tests
```
