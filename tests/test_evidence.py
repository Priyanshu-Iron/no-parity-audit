from pathlib import Path
import subprocess
import sys
import unittest
from unittest.mock import patch

from no_parity import evidence


class EvidenceTests(unittest.TestCase):
    def test_cli_reproduces_review_document_and_quotes_each_source_line(self):
        root = Path(__file__).resolve().parents[1]
        expected = (root / "docs/synthetic-evidence.md").read_text(encoding="utf-8")
        command = [sys.executable, "-B", "-m", "no_parity.evidence"]
        for _ in range(2):
            self.assertEqual(subprocess.check_output(command, cwd=root, input=b"ignored"),
                             expected.encode("utf-8"))
        for n, line in enumerate(evidence.FIXTURE.read_text().splitlines()[1:], start=2):
            self.assertIn(f"sample-events.csv line {n}\n\n> {line}\n", expected)
        self.assertIn("Access succeeded 45s later", expected)
        self.assertIn("3/5 confirmed blocks", expected)
        self.assertIn("4/5 confirmed blocks", expected)
        self.assertIn("Evidence gap", expected)
        rejected = subprocess.run([*command, "other.csv"], cwd=root, capture_output=True)
        self.assertNotEqual(rejected.returncode, 0)
        self.assertEqual(rejected.stdout, b"")

    def test_export_rejects_modified_data_before_parsing(self):
        data = evidence.FIXTURE.read_bytes().replace(b"\r\n", b"\n")
        expected = evidence.document()
        with patch.object(Path, "read_bytes", return_value=data.replace(b"\n", b"\r\n")):
            self.assertEqual(evidence.document(), expected)
        with patch.object(Path, "read_bytes", return_value=data.replace(b"test-03", b"another")), \
                patch.object(evidence, "parse_seed") as parse:
            with self.assertRaises(ValueError):
                evidence.document()
            parse.assert_not_called()
