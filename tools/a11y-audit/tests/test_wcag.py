"""Pruebas de las fórmulas WCAG: valores canónicos del estándar."""

from __future__ import annotations

import unittest

from serenity_a11y_audit.wcag import (
    composite,
    contrast_ratio,
    parse_color,
    relative_luminance,
)

BLACK = (0.0, 0.0, 0.0, 1.0)
WHITE = (1.0, 1.0, 1.0, 1.0)


class ParseColorTest(unittest.TestCase):
    def test_hex_six_digits(self) -> None:
        self.assertEqual(parse_color("#ffffff"), WHITE)
        self.assertEqual(parse_color("#000000"), BLACK)

    def test_hex_three_digits(self) -> None:
        self.assertEqual(parse_color("#fff"), WHITE)
        self.assertEqual(parse_color("#abc"), (0xAA / 255, 0xBB / 255, 0xCC / 255, 1.0))

    def test_rgb_and_rgba(self) -> None:
        self.assertEqual(parse_color("rgb(255, 0, 0)"), (1.0, 0.0, 0.0, 1.0))
        parsed = parse_color("rgba(0, 0, 0, 0.5)")
        assert parsed is not None
        self.assertAlmostEqual(parsed[3], 0.5)

    def test_not_a_color_returns_none(self) -> None:
        self.assertIsNone(parse_color("color-mix(in srgb, red 50%, blue)"))
        self.assertIsNone(parse_color("linear-gradient(90deg, red, blue)"))
        self.assertIsNone(parse_color(""))


class LuminanceTest(unittest.TestCase):
    def test_black_and_white_endpoints(self) -> None:
        self.assertEqual(relative_luminance(BLACK), 0.0)
        self.assertAlmostEqual(relative_luminance(WHITE), 1.0, places=6)

    def test_canonical_mid_grey(self) -> None:
        # WCAG worked example: #777777 has ratio ~4.48:1 against white.
        grey = parse_color("#777777")
        assert grey is not None
        self.assertAlmostEqual(contrast_ratio(grey, WHITE), 4.48, places=2)


class ContrastRatioTest(unittest.TestCase):
    def test_black_on_white_is_twenty_one(self) -> None:
        self.assertAlmostEqual(contrast_ratio(BLACK, WHITE), 21.0, places=1)

    def test_ratio_is_symmetric(self) -> None:
        self.assertAlmostEqual(contrast_ratio(WHITE, BLACK), 21.0, places=1)

    def test_alpha_foreground_composites_over_background(self) -> None:
        # Negro al 50% sobre blanco = gris medio: ratio idéntico al del sólido.
        translucent = (0.0, 0.0, 0.0, 0.5)
        solid = composite(translucent, WHITE)
        self.assertAlmostEqual(
            contrast_ratio(translucent, WHITE), contrast_ratio(solid, WHITE), places=6)


if __name__ == "__main__":
    unittest.main()
