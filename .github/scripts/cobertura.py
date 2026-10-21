#!/usr/bin/env python3
"""Resume la cobertura de los tests (web y API) en el resumen del flujo.

Lee el informe de Jest (`coverage-summary.json`, de
`--coverageReporters=json-summary`) o el XML de JaCoCo (`--jacoco`, el
`jacoco.xml` que dejan `jacoco-maven-plugin` y `scripts-agent-ai/api-coverage.sh`)
y escribe los totales en `$GITHUB_STEP_SUMMARY`, además de señalarlos en el
registro del paso.

La web no tiene umbral a propósito: la cobertura se mide para decidir con
datos, no para convertir una cifra en un examen. La API tiene un suelo
(ADR 0023, `jacoco.min-lines` / `jacoco.min-branches` en el pom): el plugin de
Maven lo aplica en la CI y aquí se aplica el mismo con `--minimo-lineas` y
`--minimo-ramas` para la vía offline.

Uso:
    .github/scripts/cobertura.py [--resumen RUTA] [--titulo TEXTO]
    .github/scripts/cobertura.py --jacoco RUTA [--minimo-lineas 0.85] [--minimo-ramas 0.65]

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

# Contadores de JaCoCo → las mismas claves que el informe de Jest, para que la
# tabla sea la misma: `statements` son instrucciones de bytecode y `functions`,
# métodos.
JACOCO_COUNTERS = (("LINE", "lines"), ("INSTRUCTION", "statements"), ("METHOD", "functions"), ("BRANCH", "branches"))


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


def load_jacoco_totals(path: Path) -> dict[str, float]:
    """Totales del XML de JaCoCo (los contadores del elemento `report`)."""
    import xml.etree.ElementTree as ET

    try:
        root = ET.parse(path).getroot()
    except FileNotFoundError:
        raise SystemExit(f"cobertura: no existe el informe {path} (¿se ejecutó la suite con JaCoCo?)")
    except ET.ParseError as error:
        raise SystemExit(f"cobertura: el informe {path} no es XML válido: {error}")
    if root.tag != "report":
        raise SystemExit(f"cobertura: el informe {path} no es un informe de JaCoCo (raíz <{root.tag}>)")
    totals: dict[str, float] = {}
    for counter in root.findall("counter"):
        key = dict(JACOCO_COUNTERS).get(counter.get("type", ""))
        if key is None:
            continue
        missed, covered = int(counter.get("missed", 0)), int(counter.get("covered", 0))
        if missed + covered:
            totals[key] = covered / (missed + covered) * 100
    if not totals:
        raise SystemExit(f"cobertura: el informe {path} no trae contadores")
    return totals


def below_floor(totals: dict[str, float], min_lines: float, min_branches: float) -> list[str]:
    """Qué métricas quedan por debajo del suelo (ratios 0–1), en texto para el log."""
    failures = []
    for key, label, minimum in (("lines", "líneas", min_lines), ("branches", "ramas", min_branches)):
        if minimum > 0 and key in totals and totals[key] < minimum * 100 - 1e-9:
            failures.append(f"{label} {totals[key]:.1f} % < suelo {minimum * 100:.0f} %")
    return failures


def render(totals: dict[str, float], title: str, source: str, floor: str = "") -> str:
    lines = [f"## {title}", "", "| Métrica | Cobertura |", "| --- | --- |"]
    for key, label in METRICS:
        if key in totals:
            lines.append(f"| {label.capitalize()} | {totals[key]:.1f} % |")
    lines += ["", f"Informe completo: `{source}` (adjunto como artefacto del flujo)."]
    lines.append(floor or "Es informativa: no hay umbral, así que no bloquea nada.")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--resumen", default=DEFAULT_SUMMARY, help=f"informe de Jest (por defecto {DEFAULT_SUMMARY})")
    parser.add_argument("--titulo", default="Cobertura de la web (Jest)")
    parser.add_argument("--jacoco", default="", help="XML de JaCoCo (API) en vez del informe de Jest")
    parser.add_argument("--minimo-lineas", type=float, default=0.0, help="suelo de líneas, ratio 0–1 (solo API)")
    parser.add_argument("--minimo-ramas", type=float, default=0.0, help="suelo de ramas, ratio 0–1 (solo API)")
    args = parser.parse_args(argv)

    if args.jacoco:
        source = args.jacoco
        totals = load_jacoco_totals(Path(source))
        failures = below_floor(totals, args.minimo_lineas, args.minimo_ramas)
        if args.minimo_lineas or args.minimo_ramas:
            floor = (
                f"Suelo (ADR 0023): líneas ≥ {args.minimo_lineas * 100:.0f} %, "
                f"ramas ≥ {args.minimo_ramas * 100:.0f} % — "
                + ("**no se cumple**: " + "; ".join(failures) if failures else "cumplido")
                + "."
            )
        else:
            floor = ""
        text = render(totals, args.titulo, source, floor)
    else:
        source = args.resumen
        totals = load_totals(Path(source))
        failures = []
        text = render(totals, args.titulo, source)

    destination = os.environ.get("GITHUB_STEP_SUMMARY")
    if destination:
        with open(destination, "a", encoding="utf-8") as handle:
            handle.write(text + "\n")
    else:
        print(text)

    print(" · ".join(f"{label}: {totals[key]:.1f}%" for key, label in METRICS if key in totals))
    if failures:
        print("cobertura: por debajo del suelo → " + "; ".join(failures), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
