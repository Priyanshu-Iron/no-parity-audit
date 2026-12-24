"""Emit one reproducible synthetic source document for local Blackboard review."""

import hashlib
from pathlib import Path
import sys

from .replay import parse_seed, replay

PACKAGE = Path(__file__).resolve().parent
FIXTURE = (PACKAGE / "static" if (PACKAGE / "static").is_dir() else PACKAGE.parent) / "sample-events.csv"
EXPECTED = "453f77c45445b5c44d35674b09b190ad1e389fa5323fbcb3c44db2587cccfd7e"


def document() -> str:
    # Only parse and quote the exact reviewed fixture, even if a local copy was replaced.
    raw = FIXTURE.read_bytes().replace(b"\r\n", b"\n")
    if hashlib.sha256(raw).hexdigest() != EXPECTED:
        raise ValueError("Expected the original synthetic sample-events.csv")
    lines = raw.decode("ascii").splitlines()
    seed = parse_seed(lines)
    baseline = replay(seed, 75)
    simulation = replay(seed, 75, repair=True)
    before, after = baseline["revocation"], simulation["revocation"]
    sections = [
        "# No-Parity | Synthetic withdrawal evidence v1",
        "Does timely acknowledgement establish that future access stopped?",
        f"The source is `sample-events.csv` (UTC, LF-normalized SHA-256 `{EXPECTED}`). "
        "All events are synthetic. Each later fetch uses the same consent.",
        f"The CSV header is `{lines[0]}`",
    ]
    for row, (case, line) in enumerate(zip(seed, lines[1:], strict=True), start=2):
        sections.append(f"## {case.request_id} | sample-events.csv line {row}")
        sections.append(f"> {line}")
        if case.acknowledged_at is None:
            sections.append("Evidence gap — The acknowledgement time is missing and the fetch outcome is inconclusive.")
        elif case.fetch_outcome == "allowed":
            ack = int((case.acknowledged_at - case.requested_at).total_seconds())
            delay = int((case.fetch_at - case.acknowledged_at).total_seconds())
            sections.append(f"The acknowledgement arrived at +{ack}s, within the 75s deadline. "
                            f"Access succeeded {delay}s later.")
    sections.extend([
        "## Calculation | original rows 2-6",
        f"At an inclusive 75s deadline, {baseline['ontime']}/{len(seed)} were on time. "
        f"{before['blocked']}/{len(seed)} confirmed blocks, "
        f"{before['allowed']} allowed and {before['unknown']} unknown. "
        "Missing evidence stays in the denominator.",
        "## Simulation | no_parity/replay.py, Journey.repaired",
        f"A simulated blocked retest 60s after the allowed test-03 fetch would give "
        f"{after['blocked']}/{len(seed)} confirmed blocks. The original observation stands. "
        "This cannot verify deletion of earlier copies.",
    ])
    return "\n\n".join(sections) + "\n"


if __name__ == "__main__":
    if len(sys.argv) != 1:
        raise SystemExit("This export accepts no arguments or external data.")
    try:
        sys.stdout.buffer.write(document().encode("utf-8"))
    except (OSError, ValueError):
        raise SystemExit("Cannot export. Check the bundled synthetic fixture.") from None
