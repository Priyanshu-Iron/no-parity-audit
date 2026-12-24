"""One synthetic journey per consent, including a single follow-up observation."""

import csv
from collections.abc import Iterable
from dataclasses import dataclass, replace
from datetime import datetime, timedelta
from pathlib import Path
from typing import Literal, TypedDict

from . import metrics

type Outcome = Literal["allowed", "blocked", "unknown"]


@dataclass(frozen=True)
class Journey:
    request_id: str
    requested_at: datetime
    revoked_at: datetime
    notified_at: datetime
    acknowledged_at: datetime | None
    fetch_at: datetime | None
    fetch_outcome: Outcome

    def __post_init__(self) -> None:
        if not self.request_id.strip() or self.fetch_outcome not in ("allowed", "blocked", "unknown"):
            raise ValueError("Invalid request ID or fetch outcome")
        stages = [self.requested_at, self.revoked_at, self.notified_at]
        if self.acknowledged_at is not None:
            stages.append(self.acknowledged_at)
        for stamp in [*stages, self.fetch_at]:
            if stamp is not None and stamp.utcoffset() != timedelta(0):
                raise ValueError("Expected UTC timestamps")
        if stages != sorted(stages):
            raise ValueError("Withdrawal, revocation, notification and acknowledgement must be in order")
        if self.fetch_at is None:
            if self.fetch_outcome != "unknown":
                raise ValueError("Confirmed outcomes require a fetch time")
        elif self.fetch_at <= stages[-1]:
            raise ValueError("Replay fetch must follow the last recorded stage")

    def repaired(self) -> "Journey":
        # Simulate a fresh denial after closing the access gap. No new evidence for timeouts.
        if self.fetch_outcome == "allowed" and self.fetch_at is not None:
            return replace(self, fetch_at=self.fetch_at + timedelta(minutes=1), fetch_outcome="blocked")
        return self


def load_seed(path: Path) -> list[Journey]:
    with path.open(encoding="utf-8-sig", newline="") as source:
        return parse_seed(source)


def parse_seed(source: Iterable[str]) -> list[Journey]:
    journeys = []
    for row in csv.DictReader(source):
        start = datetime.fromisoformat(row["withdrawn_at"])
        ack = row["acknowledged_at"]
        fetch = row["fetch_at"]
        journeys.append(Journey(
            request_id=row["request_id"],
            requested_at=start,
            revoked_at=start + timedelta(seconds=2),
            notified_at=start + timedelta(seconds=3),
            acknowledged_at=datetime.fromisoformat(ack) if ack else None,
            fetch_at=datetime.fromisoformat(fetch) if fetch else None,
            fetch_outcome=row["fetch_outcome"] or "unknown",
        ))
    if not journeys or len({j.request_id for j in journeys}) != len(journeys):
        raise ValueError("Expected a nonempty seed with unique request IDs")
    return journeys


class Replay(TypedDict):
    repair: bool
    sla: float
    journeys: list[Journey]
    ontime: int
    acked: int
    speed: metrics.Metric
    revocation: metrics.Metric
    retentionNotice: str
    retentionDisclosure: metrics.Disclosure


def replay(seed: list[Journey], sla: float, repair: bool = False) -> Replay:
    journeys = [j.repaired() for j in seed] if repair else list(seed)
    latencies = [
        (j.acknowledged_at - j.requested_at).total_seconds()
        for j in journeys if j.acknowledged_at is not None
    ]
    ontime = sum(seconds <= sla for seconds in latencies)
    outcomes = [j.fetch_outcome for j in journeys]
    return {
        "repair": repair,
        "sla": sla,
        "journeys": journeys,
        "ontime": ontime,
        "acked": len(latencies),
        "speed": metrics.speed(sla, len(journeys), ontime, len(latencies),
                               metrics.percentile(latencies, .5), metrics.percentile(latencies, .95)),
        "revocation": metrics.revocation(len(journeys), outcomes.count("blocked"), outcomes.count("allowed")),
        "retentionNotice": "Withdrawal stops future permission. The recipient may keep copies already shared.",
        "retentionDisclosure": metrics.retention_disclosure("yes"),
    }
