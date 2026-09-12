#!/usr/bin/env python3
"""Resume la cobertura de los tests de la web en el resumen del flujo.

Lee `coverage-summary.json` (el informe que produce Jest con
`--coverageReporters=json-summary`) y escribe los totales en
`$GITHUB_STEP_SUMMARY`, además de señalarlos en el registro del paso.

No hay umbral a propósito: la cobertura se mide para decidir con datos, no para
convertir una cifra en un examen. Cuando el proyecto tenga una cifra estable y
decida que no baje, el sitio para exigirlo es este mismo script.

Uso:
    .github/scripts/cobertura.py [--resumen RUTA] [--titulo TEXTO]

Sin `$GITHUB_STEP_SUMMARY` (por ejemplo, en local) solo imprime el resumen.
"""

from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

DEFAULT_SUMMARY = "apps/web-angular/coverage/coverage-summary.json"
METRICS = (("lines", "líneas"), ("statements", "sentencias"), ("functions", "funciones"), ("branches", "ramas"))


def load_totals(path: Path) -> dict[str, float]:
    """Totales de cobertura del informe de Jest, con los nombres del informe."""
    try:
        payload = json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        raise SystemExit(f"cobertura: no existe el informe {path} (¿se ejecutaron los tests con --coverage?)")
    except json.JSONDecodeError as error:
        raise SystemExit(f"cobertura: el informe {path} no es JSON válido: {error}")
    total = payload.get("total")
    if not isinstance(total, dict):
        raise SystemExit(f"cobertura: el informe {path} no trae el bloque 'total'")
    totals: dict[str, float] = {}
    for key, _ in METRICS:
        entry = total.get(key)
        if isinstance(entry, dict) and "pct" in entry:
            totals[key] = float(entry["pct"])
    if not totals:
        raise SystemExit(f"cobertura: el informe {path} no trae porcentajes")
    return totals


def render(totals: dict[str, float], title: str, source: str) -> str:
    lines = [f"## {title}", "", "| Métrica | Cobertura |", "| --- | --- |"]
    for key, label in METRICS:
        if key in totals:
            lines.append(f"| {label.capitalize()} | {totals[key]:.1f} % |")
    lines += [
        "",
        f"Informe completo: `{source}` (adjunto como artefacto del flujo).",
        "Es informativa: no hay umbral, así que no bloquea nada.",
    ]
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--resumen", default=DEFAULT_SUMMARY, help=f"informe de Jest (por defecto {DEFAULT_SUMMARY})")
    parser.add_argument("--titulo", default="Cobertura de la web (Jest)")
    args = parser.parse_args(argv)

    path = Path(args.resumen)
    totals = load_totals(path)
    text = render(totals, args.titulo, args.resumen)

    destination = os.environ.get("GITHUB_STEP_SUMMARY")
    if destination:
        with open(destination, "a", encoding="utf-8") as handle:
            handle.write(text + "\n")
    else:
        print(text)

    print(" · ".join(f"{label}: {totals[key]:.1f}%" for key, label in METRICS if key in totals))
    return 0


if __name__ == "__main__":
    sys.exit(main())
