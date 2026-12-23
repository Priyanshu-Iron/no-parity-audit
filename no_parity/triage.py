"""Synthetic telemetry. Access evidence never enters the anomaly model."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from functools import cache
from typing import TYPE_CHECKING, Annotated, Literal, TypedDict

from pydantic import BaseModel, ConfigDict, Field, model_validator

from .replay import Journey, Outcome

# Keep the dashboard and health check independent of scientific library startup.
if TYPE_CHECKING:
    import numpy as np
    from sklearn.ensemble import IsolationForest

SEED = 20261201
BASELINE_SIZE = 1500
FEATURES = ("ack_seconds", "notification_seconds", "retries", "effort_ratio")
# Separate, invented observations for the demo. Never infer these from CSV rows.
# (retry count, grant steps, withdrawal steps)
SUPPLEMENT = {
    "test-01": (0, 3, 3),
    "test-02": (6, 3, 9),
    "test-03": (0, 4, 4),
    "test-04": (None, None, None),
    "test-05": (0, 3, 3),
}

Delay = Annotated[float, Field(ge=0, le=604800)]
Count = Annotated[int, Field(ge=0, le=10000)]


class Scenario(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)

    ack_seconds: Delay | None = None
    notification_seconds: Delay | None = None
    retries: Count | None = None
    grant_steps: Annotated[int, Field(ge=1, le=10000)] | None = None
    withdrawal_steps: Count | None = None
    fetch_outcome: Outcome | None = None

    @model_validator(mode="after")
    def ordered(self) -> "Scenario":
        if (self.ack_seconds is not None and self.notification_seconds is not None
                and self.ack_seconds < self.notification_seconds):
            raise ValueError("Business acknowledgement precedes notification")
        return self

    def features(self) -> tuple[float | None, ...]:
        ratio = None
        if self.grant_steps is not None and self.withdrawal_steps is not None:
            ratio = self.withdrawal_steps / self.grant_steps
        return self.ack_seconds, self.notification_seconds, self.retries, ratio


def telemetry(j: Journey) -> Scenario:
    retries, grant, withdrawal = SUPPLEMENT.get(j.request_id, (None, None, None))
    return Scenario(
        ack_seconds=(j.acknowledged_at - j.requested_at).total_seconds() if j.acknowledged_at else None,
        notification_seconds=(j.notified_at - j.requested_at).total_seconds(),
        retries=retries, grant_steps=grant, withdrawal_steps=withdrawal, fetch_outcome=j.fetch_outcome,
    )


def normal(rng: np.random.Generator, size: int) -> np.ndarray:
    import numpy as np

    notification = rng.lognormal(np.log(3), .45, size)
    ack = notification + rng.lognormal(np.log(17), .75, size)
    retries = rng.poisson(.35, size)
    grant = rng.integers(2, 7, size)
    withdrawal = grant + rng.choice([-1, 0, 1], size, p=[.2, .6, .2])
    return np.column_stack((ack, notification, retries, withdrawal / grant))


def samples(seed: int) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    import numpy as np

    train, clean, injected = map(np.random.default_rng, np.random.SeedSequence(seed).spawn(3))
    baseline = normal(train, BASELINE_SIZE)
    held_out = normal(clean, 300)
    unusual = normal(injected, 120)
    # Equal groups: slow acknowledgement, delayed delivery, retries + friction, all four.
    unusual[:30, 0] += 90
    unusual[30:60, :2] += 25
    unusual[60:90, 2:] += [5, 2]
    unusual[90:] += [180, 45, 7, 3]
    return baseline, held_out, unusual


class Reference(TypedDict):
    p05: float
    median: float
    p95: float


class Evaluation(TypedDict):
    normal: int
    false_alerts: int
    injected: int
    missed_injected: int
    method: str


class Method(TypedDict):
    name: str
    sklearn_version: str
    numpy_version: str
    seed: int
    baseline_size: int
    trees: int
    samples_per_tree: int
    contamination: float
    threshold: float
    direction: str
    reference: dict[str, Reference]
    evaluation: Evaluation


@dataclass(frozen=True)
class Detector:
    forest: IsolationForest
    method: Method


@cache
def detector() -> Detector:
    import numpy as np
    import sklearn
    from sklearn.ensemble import IsolationForest

    baseline, clean, injected = samples(SEED)
    forest = IsolationForest(n_estimators=160, max_samples=256, contamination=.05,
                             random_state=SEED, n_jobs=1).fit(baseline)
    threshold = float(-forest.offset_)
    reference = {
        key: Reference(p05=float(low), median=float(mid), p95=float(high))
        for key, (low, mid, high) in zip(FEATURES, np.quantile(baseline, [.05, .5, .95], axis=0).T)
    }
    evaluation = Evaluation(
        normal=len(clean), false_alerts=int(np.sum(-forest.score_samples(clean) > threshold)),
        injected=len(injected), missed_injected=int(np.sum(-forest.score_samples(injected) <= threshold)),
        method="Independent synthetic draws. Injected groups of 30 add acknowledgement delay, "
               "delivery delay, retries with extra effort, or all four. Model flags only.",
    )
    return Detector(forest, Method(
        name="IsolationForest", sklearn_version=sklearn.__version__, numpy_version=np.__version__,
        seed=SEED, baseline_size=len(baseline), threshold=threshold,
        trees=forest.n_estimators, samples_per_tree=forest.max_samples_, contamination=forest.contamination,
        direction="Higher −score_samples is more unusual. Flag strictly above the training 95th percentile.",
        reference=reference, evaluation=evaluation,
    ))


class ReplayEvidence(TypedDict):
    revoked_at: datetime
    original_fetch_at: datetime | None
    original_outcome: Outcome
    retest_at: datetime | None


class Case(TypedDict):
    id: str
    inputs: Scenario
    replay: ReplayEvidence | None
    observed: dict[str, float | None]
    score: float | None
    flagged: bool | None
    post_revocation_allowed: bool | None
    priority: Literal["Investigate", "Review", "Collect evidence", "Routine"]
    action: str


class Report(TypedDict):
    repair: bool
    model: Method
    cases: list[Case]
    provenance: str
    limitations: str


def assess(key: str, row: Scenario, model: Detector, replay: ReplayEvidence | None = None) -> Case:
    features = row.features()
    score = flagged = None
    if None not in features:
        score = float(-model.forest.score_samples([features])[0])
        flagged = score > model.method["threshold"]

    allowed = row.fetch_outcome == "allowed" if row.fetch_outcome in ("allowed", "blocked") else None
    actions = []
    if allowed:
        actions.append("A later fetch succeeded under the revoked consent. Trace the authorisation decision "
                       "and retest after repair.")
    if flagged:
        checks = {
            "ack_seconds": "check acknowledgement timestamps",
            "notification_seconds": "trace notification delivery",
            "retries": "inspect retry logs",
            "effort_ratio": "compare required steps on matched journeys",
        }
        outside = []
        for name, value in zip(FEATURES, features, strict=True):
            ref = model.method["reference"][name]
            if value is not None and not ref["p05"] <= value <= ref["p95"]:
                outside.append(checks[name])
        if outside:
            steps = ", ".join(outside[:-1]) + " and " + outside[-1] if len(outside) > 1 else outside[0]
            actions.append("For values outside the middle 90%, " + steps + ".")
        else:
            actions.append("Review the combination of delays, retries and effort against similar journeys.")
    if allowed is None:
        actions.append("Obtain a conclusive same-consent fetch result after revocation.")
    if score is None:
        actions.append("Collect the missing telemetry before scoring.")
    if not actions:
        actions.append("Keep the denial evidence and repeat the test at the next scheduled review.")
    priority = ("Investigate" if allowed else "Review" if flagged else
                "Collect evidence" if allowed is None or score is None else "Routine")
    return Case(id=key, inputs=row, replay=replay, observed=dict(zip(FEATURES, features, strict=True)),
                score=score, flagged=flagged, post_revocation_allowed=allowed,
                priority=priority, action=" ".join(actions))


def triage(journeys: list[Journey], repair: bool, scenario: Scenario | None = None) -> Report:
    model = detector()
    cases = []
    for original in journeys:
        current = original.repaired() if repair else original
        evidence = ReplayEvidence(
            revoked_at=original.revoked_at, original_fetch_at=original.fetch_at,
            original_outcome=original.fetch_outcome,
            retest_at=current.fetch_at if current != original else None,
        )
        cases.append(assess(original.request_id, telemetry(current), model, evidence))
    if scenario is not None:
        cases.append(assess("scenario", scenario, model))
    order = ("Investigate", "Review", "Collect evidence", "Routine")
    cases.sort(key=lambda c: (order.index(c["priority"]),
                              -c["score"] if c["score"] is not None else float("inf"), c["id"]))
    return Report(
        repair=repair, model=model.method, cases=cases,
        provenance="Synthetic replay times from withdrawal request. Notification, retries and steps are "
                   "simulated. The optional scenario is hypothetical. Repair only retests test-03.",
        limitations="Scores estimate unusualness. They cannot establish exact causes, probabilities of "
                    "misconduct or performance on real providers. No provider events were verified. "
                    "Blocking future access cannot prove deletion of previously shared copies.",
    )
