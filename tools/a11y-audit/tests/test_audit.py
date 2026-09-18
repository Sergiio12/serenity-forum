"""Pruebas de punta a punta: política + estilos mínimos → salidas y códigos."""

from __future__ import annotations

import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path

from serenity_a11y_audit.audit import Policy
from serenity_a11y_audit.cli import main

GOOD_STYLES = """
:root {
  --panel: #ffffff;
  --text: #111111;
  --accent: #1e7a54;
  --on-accent: #ffffff;
}

html[data-theme='dark'] {
  --panel: #171c19;
  --text: #c7cfc9;
  --accent: #4fae83;
  --on-accent: #171c19;
}
"""

BROKEN_STYLES = GOOD_STYLES.replace("--text: #111111;", "--text: #cccccc;")

GOOD_POLICY = {
    "review-by": "2999-01-01",
    "styles": ["styles.scss"],
    "pairs": [
        {"fg": "--text", "bg": "--panel", "min": 4.5, "context": "texto"},
        {"fg": "--on-accent", "bg": "--accent", "min": 4.5, "context": "CTA"},
        {"fg": "--missing", "bg": "--panel", "min": 4.5, "context": "token fantasma"},
    ],
}


@contextlib.contextmanager
def workspace(styles: str = GOOD_STYLES, policy_data: dict = GOOD_POLICY):
    """Mini repositorio: styles.scss + .a11y-audit.json, y el cwd listo."""
    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / "styles.scss").write_text(styles, encoding="utf-8")
        (root / ".a11y-audit.json").write_text(json.dumps(policy_data), encoding="utf-8")
        yield root


class AuditEndToEndTest(unittest.TestCase):
    def run_cli(self, root: Path, *extra: str) -> tuple[int, str]:
        buffer = io.StringIO()
        with contextlib.redirect_stdout(buffer):
            code = main(["--policy", str(root / ".a11y-audit.json"), *extra])
        return code, buffer.getvalue()

    def test_green_report_is_exit_zero(self) -> None:
        with workspace() as root:
            code, output = self.run_cli(root)
        self.assertEqual(code, 0)
        self.assertIn("cumple la política WCAG AA", output)
        # tokens fantasma se informan, no rompen la comprobación
        self.assertIn("No computables", output)

    def test_a_pair_below_aa_is_exit_one_and_names_the_theme(self) -> None:
        with workspace(styles=BROKEN_STYLES) as root:
            code, output = self.run_cli(root)
        self.assertEqual(code, 1)
        self.assertIn("[light] --text sobre --panel", output)
        self.assertNotIn("[dark] --text", output)

    def test_json_format_is_machine_readable(self) -> None:
        with workspace(styles=BROKEN_STYLES) as root:
            code, output = self.run_cli(root, "--format", "json")
        self.assertEqual(code, 1)
        payload = json.loads(output)
        self.assertFalse(payload["ok"])
        fails = [f for f in payload["findings"] if f["severity"] == "fail"]
        self.assertEqual(len(fails), 1)
        self.assertEqual(fails[0]["theme"], "light")

    def test_expired_policy_is_a_failure_in_itself(self) -> None:
        policy = {**GOOD_POLICY, "review-by": "2001-01-01"}
        with workspace(policy_data=policy) as root:
            code, output = self.run_cli(root)
        self.assertEqual(code, 1)
        self.assertIn("tocaba revisarla", output)

    def test_wrong_usage_is_exit_two(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            code, err = self.run_cli_capture_err(Path(tmp))
        self.assertEqual(code, 2)
        self.assertIn("no existe la política", err)

    def run_cli_capture_err(self, root: Path) -> tuple[int, str]:
        buffer = io.StringIO()
        with contextlib.redirect_stderr(buffer):
            code = main(["--policy", str(root / "nope.json")])
        return code, buffer.getvalue()


class PolicyLoadTest(unittest.TestCase):
    def test_pairs_and_review_date(self) -> None:
        with workspace() as root:
            policy = Policy.load(root / ".a11y-audit.json")
        self.assertEqual(len(policy.pairs), 3)
        self.assertEqual(policy.pairs[0].fg, "--text")
        self.assertEqual(policy.review_by.isoformat(), "2999-01-01")


if __name__ == "__main__":
    unittest.main()
