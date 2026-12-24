# No-Parity | Synthetic withdrawal evidence v1

Does timely acknowledgement establish that future access stopped?

The source is `sample-events.csv` (UTC, LF-normalized SHA-256 `453f77c45445b5c44d35674b09b190ad1e389fa5323fbcb3c44db2587cccfd7e`). All events are synthetic. Each later fetch uses the same consent.

The CSV header is `request_id,withdrawn_at,acknowledged_at,fetch_at,fetch_outcome`

## test-01 | sample-events.csv line 2

> test-01,2026-12-01T09:00:00Z,2026-12-01T09:00:05Z,2026-12-01T09:01:00Z,blocked

## test-02 | sample-events.csv line 3

> test-02,2026-12-01T10:00:00Z,2026-12-01T10:01:00Z,2026-12-01T10:02:00Z,blocked

## test-03 | sample-events.csv line 4

> test-03,2026-12-01T11:00:00Z,2026-12-01T11:01:15Z,2026-12-01T11:02:00Z,allowed

The acknowledgement arrived at +75s, within the 75s deadline. Access succeeded 45s later.

## test-04 | sample-events.csv line 5

> test-04,2026-12-01T12:00:00Z,,2026-12-01T12:02:00Z,unknown

Evidence gap — The acknowledgement time is missing and the fetch outcome is inconclusive.

## test-05 | sample-events.csv line 6

> test-05,2026-12-01T13:00:00Z,2026-12-01T13:00:20Z,2026-12-01T13:01:00Z,blocked

## Calculation | original rows 2-6

At an inclusive 75s deadline, 4/5 were on time. 3/5 confirmed blocks, 1 allowed and 1 unknown. Missing evidence stays in the denominator.

## Simulation | no_parity/replay.py, Journey.repaired

A simulated blocked retest 60s after the allowed test-03 fetch would give 4/5 confirmed blocks. The original observation stands. This cannot verify deletion of earlier copies.
