# No-Parity Audit Lab

**Make the right to say no measurable.** A working, dependency-free, privacy-first prototype for IRYS Challenge 02, developed as a practical extension of *The Unpaid No* research.

## Run locally

Open `index.html` in Chrome (or use VS Code Live Server). No build, package install, API key or backend needed. For a local HTTP server from this folder:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Visit http://127.0.0.1:8765. Run `node --test` (Node 18+) for the calculation tests and an in-memory check of the scripts loaded by `index.html`.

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

Use only synthetic or anonymous evidence. Never enter personal details, bank statements or private references. All calculations run locally. There are no app network calls, analytics, browser storage or live provider integrations. The app reads supplied outcomes and cannot independently verify their cause or perform a fetch. JSON includes audit context, aggregate inputs, results, benchmarks and the separate disclosure assessment. Raw rows and IDs are excluded. Print preview includes the AA scenario and sources. Disable browser headers and footers before sharing a PDF if they show a local file path.

All metrics are proposed research benchmarks, not statutory requirements, legal advice, or certification. The ₹30–38 scenario assumes 11.3 successful seven-month fetches at the AA utility fee; it is not an observed average, profit, or actual DPDP Consent Manager pricing. AAs and DPDP Consent Managers are separate regimes.

## Demo walkthrough (under 3 minutes)

1. Open `index.html` and click **Load illustrative audit**. Point out the 65%, 1.67× and 93% results and their proposed targets.
2. Select **04 · Revocation**. Show why three confirmed blocks, one allowed fetch and one unknown give **3/5 = 60%**. Change allowed to 0 and blocked to 5. The access target is met while the notice still lacks a retention explanation.
3. Import [sample-events.csv](sample-events.csv) with the 60-second SLA. Acknowledgement is now 3/5 on time, including one case exactly at 60 seconds. Revocation returns to 3/5 for a different reason. Disclosure returns to Unknown. Import [sample-acknowledgements.csv](sample-acknowledgements.csv) to change only acknowledgement to 7/10.
4. Compare seven-month and one-month AA fee scenarios and volume tiers. Explain the hypothetical fetch count and the separate regulatory regimes.
5. Export JSON or open **Print / PDF**. Show the denominator, unknown evidence, retention caveat and source links. Use **Reset** to clear the audit.

## Evidence

- [Sahamati fee schedule](https://sahamati.org.in/schedule-of-fees/)
- [Sahamati economic model FAQ](https://sahamati.org.in/frequently-asked-questions-on-the-economic-model/)
- [Sahamati December 2026 economic model announcement](https://sahamati.org.in/media-article/account-aggregator-ecosystem-moves-towards-a-sustainable-economic-model-from-december-01-2026/)
- [DPDP Rules 2025](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf), First Schedule, Part B.
- [The Unpaid No — research post](https://www.linkedin.com/feed/update/urn:li:activity:7541144132631642112/)

## Project status

Working open-source prototype, released under the [MIT License](LICENSE). Data is illustrative, not a provider audit. Demo recording and live deployment are planned.
