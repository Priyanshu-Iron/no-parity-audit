"""Pure counterparts of audit.js for numeric inputs. None represents missing evidence."""

from math import ceil, isfinite
from typing import Literal, NotRequired, TypedDict

MAX_COUNT = 2**53 - 1
type Number = float | None


class Metric(TypedDict):
    state: Literal["pass", "fail", "none", "error"]
    value: Number
    note: str
    p50: NotRequired[Number]
    p95: NotRequired[Number]
    sla: NotRequired[float]
    withdrawals: NotRequired[int]
    blocked: NotRequired[int]
    allowed: NotRequired[int]
    unknown: NotRequired[int]


class Disclosure(TypedDict):
    state: Literal["explained", "unexplained", "unknown"]
    note: str


def _missing(note: str = "Missing evidence is not a pass.") -> Metric:
    return {"state": "none", "value": None, "note": note}


def _error(note: str) -> Metric:
    return {"state": "error", "value": None, "note": note}


def _valid(*values: float) -> bool:
    return all(type(x) in (int, float) and isfinite(x) and x >= 0 for x in values)


def _counts(*values: float) -> bool:
    return _valid(*values) and all(int(x) == x for x in values)


def revenue(total: Number, dependent: Number) -> Metric:
    if total is None or dependent is None:
        return _missing()
    if not _valid(total, dependent) or dependent > total:
        return _error("Enter non-negative figures with consent-dependent revenue no greater than total.")
    if not total:
        return _missing("No revenue denominator; cannot assess dependence.")
    value = dependent / total * 100
    return {
        "state": "pass" if value == 0 else "fail",
        "value": value,
        "note": "No conditional revenue reported." if value == 0 else
                "Consent-dependent revenue merits review; it is not evidence of misconduct.",
    }


def effort(grant: Number, withdraw: Number, grant_n: int | None,
           withdraw_n: int | None, blockers: bool = False) -> Metric:
    if grant is None or withdraw is None or grant_n is None or withdraw_n is None:
        return _missing()
    if not _valid(grant, withdraw) or not _counts(grant_n, withdraw_n):
        return _error("Enter valid non-negative steps and whole-number sample sizes.")
    if not grant or not grant_n or not withdraw_n:
        return _missing("A matched sample and non-zero grant step count are needed.")
    value = withdraw / grant
    if not isfinite(value):
        return _error("Withdrawal effort exceeds the numeric range.")
    if blockers:
        note = "Additional mandatory blockers were reported."
    elif value <= 1:
        note = "Withdrawal requires no more median steps than granting."
    else:
        note = "Withdrawal requires more median steps than granting."
    return {"state": "pass" if value <= 1 and not blockers else "fail", "value": value, "note": note}


def speed(sla: Number, requests: int | None, ontime: int | None, acked: int | None,
          p50: Number = None, p95: Number = None) -> Metric:
    if sla is not None and (not _valid(sla) or not sla):
        return _error("Enter a positive SLA.")
    if sla is None or requests is None or ontime is None or acked is None:
        return _missing()
    if not _counts(requests, ontime, acked) or not ontime <= acked <= requests:
        return _error("Use a positive SLA and consistent counts: on-time ≤ acknowledged ≤ total.")
    latencies = [x for x in (p50, p95) if x is not None]
    if not _valid(*latencies) or latencies != sorted(latencies) or (not acked and latencies):
        return _error("Check acknowledgement latency values.")
    if not requests:
        return _missing("No withdrawal requests to assess.")
    value = 100.0 * ontime / requests
    return {
        "state": "pass" if value >= 95 else "fail",
        "value": value,
        "note": f"{requests - acked} unacknowledged; {acked - ontime} acknowledged late.",
        "p50": p50, "p95": p95, "sla": sla,
    }


def revocation(withdrawals: int | None, blocked: int | None, allowed: int | None) -> Metric:
    counts = [x for x in (withdrawals, blocked, allowed) if x is not None]
    if not _counts(*counts) or any(x > MAX_COUNT for x in counts):
        return _error("Enter non-negative whole counts for all three fields.")
    if withdrawals is not None and (blocked or 0) + (allowed or 0) > withdrawals:
        return _error("Blocked plus allowed cannot exceed sampled withdrawals.")
    if withdrawals is None or blocked is None or allowed is None:
        return _missing("Enter the sample size and both confirmed counts. Use 0 when none were confirmed.")
    if not withdrawals:
        return _missing("No sampled withdrawals to assess.")
    unknown = withdrawals - blocked - allowed
    if allowed:
        note = "Future access succeeded after withdrawal. Review each allowed fetch."
    elif unknown:
        note = "Some withdrawals lack a conclusive fetch result."
    else:
        note = "Every sampled withdrawal has a confirmed block."
    return {
        "state": "pass" if blocked == withdrawals else "fail",
        "value": 100.0 * blocked / withdrawals,
        "note": note,
        "withdrawals": withdrawals, "blocked": blocked, "allowed": allowed, "unknown": unknown,
    }


def retention_disclosure(answer: str | None) -> Disclosure:
    if answer == "yes":
        return {"state": "explained", "note": "The user was told what happens to previously shared data."}
    if answer == "no":
        return {"state": "unexplained", "note": "The user received no explanation of prior data retention."}
    return {"state": "unknown", "note": "There is no evidence of what the user was told about retention."}


def percentile(values: list[float], p: float) -> Number:
    return sorted(values)[max(0, ceil(p * len(values)) - 1)] if values else None
