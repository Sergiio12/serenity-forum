"""Pruebas del lector de tokens SCSS y de la composición del modo calma."""

from __future__ import annotations

import tempfile
import unittest
from pathlib import Path

from serenity_a11y_audit.tokens import load_themes, parse_themes

SAMPLE = """
/* Los colores que el foro elige primero. */
:root {
  --bg: #ffffff;
  --panel: #fafafa;
  --text: #111111;
  --alias: var(--text);

  @media (min-width: 860px) {
    --nav-height: 97px;
  }
}

html[data-theme='dark'] {
  --bg: #000000; // noche cerrada
  --panel: #101010;
  --text: #f0f0f0;
}

html.calm-mode {
  --accent: #657a6c;
}

html.calm-mode[data-theme='dark'] {
  --accent: #a7b8ad;
}
"""


class ParseThemesTest(unittest.TestCase):
    def test_extracts_light_and_dark(self) -> None:
        themes = parse_themes(SAMPLE)
        self.assertEqual(themes["light"].tokens["--bg"], "#ffffff")
        self.assertEqual(themes["dark"].tokens["--panel"], "#101010")
        self.assertNotIn("light", [t for t in ("dark", "calm") if t == "light"])

    def test_comments_and_nested_blocks_are_ignored(self) -> None:
        themes = parse_themes(SAMPLE)
        # Free-standing junk below any open block never counts as a token.
        self.assertEqual(themes["light"].tokens["--nav-height"], "97px")
        self.assertNotIn("--accent", themes["light"].tokens)

    def test_var_references_resolve_within_the_theme(self) -> None:
        themes = parse_themes(SAMPLE)
        self.assertEqual(themes["light"].resolve("--alias"), "#111111")
        self.assertIsNone(themes["light"].resolve("--missing"))


class DerivedThemesTest(unittest.TestCase):
    def test_calm_composes_over_light_and_dark(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            styles = Path(tmp) / "styles.scss"
            styles.write_text(SAMPLE, encoding="utf-8")
            themes = load_themes([styles])
        self.assertEqual(themes["calm-light"].tokens["--accent"], "#657a6c")
        self.assertEqual(themes["calm-light"].tokens["--bg"], "#ffffff")
        self.assertEqual(themes["calm-dark"].tokens["--accent"], "#a7b8ad")
        self.assertEqual(themes["calm-dark"].tokens["--panel"], "#101010")
        self.assertNotIn("calm", themes)


if __name__ == "__main__":
    unittest.main()
