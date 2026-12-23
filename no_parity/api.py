"""Loopback demo. Only the dashboard assets below are public."""

from pathlib import Path
from typing import Annotated, Literal, TypedDict

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from . import metrics
from .replay import Replay, load_seed, replay
from .triage import Report, Scenario, triage

app = FastAPI(title="No-Parity Audit Lab", docs_url=None, redoc_url=None)
PACKAGE = Path(__file__).resolve().parent
PUBLIC = PACKAGE / "static" if (PACKAGE / "static").is_dir() else PACKAGE.parent
ASSETS = {
    "index.html", "audit.js", "app.js", "receipts.js", "replay.js", "triage.js", "styles.css",
    "sample-events.csv", "sample-acknowledgements.csv",
}


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, allow_inf_nan=False)


Count = Annotated[int, Field(ge=0, le=metrics.MAX_COUNT)]
Amount = Annotated[float, Field(ge=0)]
Seconds = Annotated[float, Field(gt=0)]


class AuditInput(Input):
    total: Amount | None = None
    dependent: Amount | None = None
    grant: Amount | None = None
    withdraw: Amount | None = None
    grantN: Count | None = None
    withdrawN: Count | None = None
    blockers: bool = False
    sla: Seconds | None = None
    requests: Count | None = None
    ontime: Count | None = None
    acked: Count | None = None
    p50: Amount | None = None
    p95: Amount | None = None
    withdrawals: Count | None = None
    blocked: Count | None = None
    allowed: Count | None = None
    retention: Literal["yes", "no", "unknown"] | None = None


class ReplayInput(Input):
    sla: Seconds = 60
    repair: bool = False


class TriageInput(Input):
    repair: bool = False
    scenario: Scenario | None = None


class Results(TypedDict):
    revenue: metrics.Metric
    effort: metrics.Metric
    speed: metrics.Metric
    revocation: metrics.Metric


class Audit(TypedDict):
    results: Results
    retentionDisclosure: metrics.Disclosure


@app.exception_handler(RequestValidationError)
async def invalid_input(request: Request, exc: RequestValidationError) -> JSONResponse:
    # Don't echo submitted values (including non-JSON floats) in validation responses.
    return JSONResponse(status_code=422, content={
        "detail": [{"loc": e["loc"], "type": e["type"]} for e in exc.errors()]
    })


@app.post("/api/audit")
def audit(data: AuditInput) -> Audit:
    return {
        "results": {
            "revenue": metrics.revenue(data.total, data.dependent),
            "effort": metrics.effort(data.grant, data.withdraw, data.grantN, data.withdrawN, data.blockers),
            "speed": metrics.speed(data.sla, data.requests, data.ontime, data.acked, data.p50, data.p95),
            "revocation": metrics.revocation(data.withdrawals, data.blocked, data.allowed),
        },
        "retentionDisclosure": metrics.retention_disclosure(data.retention),
    }


@app.post("/api/replay")
def run_replay(options: ReplayInput) -> Replay:
    return replay(load_seed(PUBLIC / "sample-events.csv"), options.sla, options.repair)


@app.post("/api/triage")
def run_triage(options: TriageInput) -> Report:
    return triage(load_seed(PUBLIC / "sample-events.csv"), options.repair, options.scenario)


@app.get("/", include_in_schema=False)
def dashboard() -> FileResponse:
    return asset("index.html")


@app.get("/{name}", include_in_schema=False)
def asset(name: str) -> FileResponse:
    if name not in ASSETS or (PUBLIC / name).is_symlink():
        raise HTTPException(status_code=404)
    return FileResponse(PUBLIC / name)
