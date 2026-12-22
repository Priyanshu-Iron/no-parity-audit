# No-Parity Audit Lab

**Make the right to say no measurable.** A working, dependency-free, privacy-first prototype for IRYS Challenge 02, developed as a practical extension of *The Unpaid No* research.

## Run locally

Open `index.html` in Chrome (or use VS Code Live Server). No build, package install, API key or backend needed. For a local HTTP server from this folder:

```sh
python3 -m http.server 8765 --bind 127.0.0.1
```

Visit http://127.0.0.1:8765. Run logic tests with `node --test audit.test.js` (Node 18+).

## What it does

- Three independent audit metrics with validation: consent-dependent revenue, withdrawal/grant effort ratio, percentage of withdrawal requests acknowledged in a declared SLA (including unacknowledged requests in the denominator).
- Optional local acknowledgement CSV parser with duplicate detection, median and nearest-rank p95 for acknowledged samples.
- Scenario calculator based on Sahamati's published AA utility fee ranges and volume-tier rates.
- Illustrative sample and reset, JSON report download, browser print-to-PDF, responsive layout.
- No real providers rated, no user records or bank statements needed, no API calls, analytics or browser persistence. File contents stay on the device.

All metrics are proposed research benchmarks, not statutory requirements, legal advice, or certification. The ₹30–38 scenario assumes 11.3 successful seven-month fetches at the AA utility fee; it is not an observed average, profit, or actual DPDP Consent Manager pricing. AAs and DPDP Consent Managers are separate regimes.

## Demo walkthrough (under 3 minutes)

1. Show the landing page and explain why per-fetch revenue can differ from the right to refuse.
2. Click **Load illustrative audit**: demonstrate 65% conditional revenue, 1.67× withdrawal effort, 93% on-time acknowledgement, and why each metric misses its proposed target.
3. Change total/dependent revenue or median steps to see a metric update. Show the CSV importer and why unacknowledged requests remain in the denominator.
4. Compare seven-month and one-month fetch scenarios; explain the assumption, not an observed price.
5. Export JSON or print the audit report. Show the primary-source links and limits. No personal data leaves the browser.

## Evidence

- [Sahamati fee schedule](https://sahamati.org.in/schedule-of-fees/)
- [Sahamati economic model FAQ](https://sahamati.org.in/frequently-asked-questions-on-the-economic-model/)
- [Sahamati December 2026 economic model announcement](https://sahamati.org.in/media-article/account-aggregator-ecosystem-moves-towards-a-sustainable-economic-model-from-december-01-2026/)
- [DPDP Rules 2025](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf), First Schedule, Part B.
- [The Unpaid No — research post](https://www.linkedin.com/feed/update/urn:li:activity:7541144132631642112/)

## Project status

Working open-source prototype, released under the [MIT License](LICENSE). Data is illustrative, not a provider audit. Demo recording and live deployment are planned.
