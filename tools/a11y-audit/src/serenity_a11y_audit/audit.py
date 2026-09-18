"""Motor del auditor: política de pares, evaluación WCAG y hallazgos."""

from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import date
from pathlib import Path

from serenity_a11y_audit.tokens import Theme, load_themes
from serenity_a11y_audit.wcag import contrast_ratio, parse_color

SEVERITY_ORDER = {"info": 0, "fail": 1}


@dataclass
class PairRule:
    """Un par frente/fondo que el foro USA de verdad, con su suelo AA."""

    fg: str
    bg: str
    minimum: float
    context: str


@dataclass
class Finding:
    severity: str  # "info" | "fail"
    theme: str
    fg: str
    bg: str
    ratio: float | None
    minimum: float
    context: str
    detail: str


@dataclass
class Policy:
    styles: list[str]
    pairs: list[PairRule]
    review_by: date | None

    @staticmethod
    def load(path: Path) -> Policy:
        data = json.loads(path.read_text(encoding="utf-8"))
        pairs = [
            PairRule(
                fg=str(item["fg"]),
                bg=str(item["bg"]),
                minimum=float(item.get("min", 4.5)),
                context=str(item.get("context", "")),
            )
            for item in data.get("pairs", [])
        ]
        review_raw = data.get("review-by")
        review = date.fromisoformat(review_raw) if review_raw else None
        return Policy(
            styles=[str(item) for item in data.get("styles", [])],
            pairs=pairs,
            review_by=review,
        )


def evaluate_pair(rule: PairRule, theme: Theme) -> Finding:
    """Evalúa un par en un tema: ratio si computable, o explicación de por qué no."""
    # Los pares de la política son tokens, pero también se admiten literales
    # (#fff, #171c19): el contexto «texto blanco sobre el acento» los necesita.
    fg_raw = rule.fg if not rule.fg.startswith("--") else theme.resolve(rule.fg)
    bg_raw = rule.bg if not rule.bg.startswith("--") else theme.resolve(rule.bg)
    if fg_raw is None or bg_raw is None:
        missing = rule.fg if fg_raw is None else rule.bg
        return Finding(
            "info", theme.name, rule.fg, rule.bg, None, rule.minimum, rule.context,
            f"token sin resolver en este tema: {missing}",
        )
    fg_color = parse_color(fg_raw)
    bg_color = parse_color(bg_raw)
    if fg_color is None or bg_color is None:
        which = rule.fg if fg_color is None else rule.bg
        return Finding(
            "info", theme.name, rule.fg, rule.bg, None, rule.minimum, rule.context,
            "color no computable estáticamente en "
            f"{which}: {fg_raw if fg_color is None else bg_raw}",
        )
    if bg_color[3] < 1.0:
        # Un fondo con alfa se mezcla con lo que haya debajo y aquí no hay
        # navegador que lo resuelva: declararlo «no computable» es la medida
        # honesta (el fg con alfa sí se composita sobre el fondo, eso es fiel).
        return Finding(
            "info", theme.name, rule.fg, rule.bg, None, rule.minimum, rule.context,
            f"fondo con alfa ({rule.bg}={bg_raw}): no computable sin saber qué hay debajo",
        )
    ratio = contrast_ratio(fg_color, bg_color)
    if ratio + 1e-9 < rule.minimum:
        return Finding(
            "fail", theme.name, rule.fg, rule.bg, ratio, rule.minimum, rule.context,
            f"por debajo del suelo AA ({rule.minimum}:1)",
        )
    return Finding(
        "info", theme.name, rule.fg, rule.bg, ratio, rule.minimum, rule.context, "cumple",
    )


def run_audit(policy: Policy, root: Path, today: date | None = None) -> list[Finding]:
    """Aplica la política: cada par, en cada tema presente en los SCSS."""
    themes = load_themes([root / styles for styles in policy.styles])
    findings: list[Finding] = []
    for rule in policy.pairs:
        for theme in themes.values():
            findings.append(evaluate_pair(rule, theme))
    today = today or date.today()
    if policy.review_by and today > policy.review_by:
        findings.append(
            Finding(
                "fail", "-", "-", "-", None, 0, "política",
                f"la política tocaba revisarla antes de {policy.review_by.isoformat()}: "
                "como la de deps-audit, caduca para no pudrirse",
            )
        )
    return findings
