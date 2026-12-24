"""Stateless demo. Only the dashboard assets below are public."""

from pathlib import Path
from threading import Lock
from typing import Annotated, Literal, TypedDict

from fastapi import HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from . import metrics
from .http_policy import DashboardAPI, JsonRoute
from .replay import Replay, load_seed, replay
from .triage import Report, Scenario, triage

MAX_BODY_BYTES = 4096
app = DashboardAPI(
    title="No-Parity Audit Lab", docs_url=None, redoc_url=None, max_body_size=MAX_BODY_BYTES
)
app.router.route_class = JsonRoute
triage_lock = Lock()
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
    # Unexpected keys can contain submitted data too.
    return JSONResponse(status_code=422, content={
        "detail": [{"loc": e["loc"][:-1] if e["type"] == "extra_forbidden" else e["loc"],
                    "type": e["type"]} for e in exc.errors()]
    })


@app.get("/healthz", include_in_schema=False)
async def health() -> dict[str, str]:
    return {"status": "ok"}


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
    # A cold cache can otherwise fit multiple forests concurrently. Don't queue
    # CPU-bound work behind another visitor or block the event loop.
    if not triage_lock.acquire(blocking=False):
        raise HTTPException(503, "Triage busy. Retry shortly.", headers={"Retry-After": "3"})
    try:
        return triage(load_seed(PUBLIC / "sample-events.csv"), options.repair, options.scenario)
    finally:
        triage_lock.release()


@app.get("/", include_in_schema=False)
def dashboard() -> FileResponse:
    return asset("index.html")


@app.get("/{name}", include_in_schema=False)
def asset(name: str) -> FileResponse:
    path = PUBLIC / name
    if name not in ASSETS or path.is_symlink() or not path.is_file():
        raise HTTPException(status_code=404)
    return FileResponse(path)
