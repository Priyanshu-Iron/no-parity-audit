"""Check a local audit export against its separate integrity receipt."""

import argparse
import hashlib
import json
from pathlib import Path
import re

MAX_REPORT = 5 * 1024 * 1024


def read_file(path: Path, limit: int) -> bytes:
    if not path.is_file():
        raise ValueError("Expected a regular file.")
    with path.open("rb") as stream:
        data = stream.read(limit + 1)
    if not 0 < len(data) <= limit:
        raise ValueError(f"Expected a file of 1 to {limit} bytes.")
    return data


def parse_receipt(data: bytes) -> tuple[int, str]:
    proof = json.loads(data.decode("utf-8-sig"))
    fields = {"format", "version", "algorithm", "digest", "byteLength"}
    if not isinstance(proof, dict) or set(proof) != fields:
        raise ValueError("Invalid receipt fields.")
    if (proof["format"] != "no-parity-audit-receipt"
            or type(proof["version"]) is not int or proof["version"] != 1):
        raise ValueError("Unsupported receipt format or version.")
    if proof["algorithm"] != "SHA-256":
        raise ValueError("Expected SHA-256.")
    length, digest = proof["byteLength"], proof["digest"]
    if type(length) is not int or not 0 < length <= MAX_REPORT:
        raise ValueError("Invalid receipt byte length.")
    if not isinstance(digest, str) or not re.fullmatch("[0-9a-f]{64}", digest):
        raise ValueError("Invalid SHA-256 digest.")
    return length, digest


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", type=Path)
    parser.add_argument("receipt", type=Path)
    args = parser.parse_args()
    try:
        length, digest = parse_receipt(read_file(args.receipt, 4096))
        data = read_file(args.report, MAX_REPORT)
    except (OSError, RecursionError, UnicodeError, json.JSONDecodeError):
        parser.error("Check file readability and receipt JSON.")
    except ValueError as error:
        parser.error(str(error))
    if len(data) != length or hashlib.sha256(data).hexdigest() != digest:
        print("Mismatch in byte length or SHA-256 digest.")
        return 1
    print("Match for byte length and SHA-256 digest.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
