#!/usr/bin/env python3
"""Métricas del build de producción de la SPA: tamaño inicial, trozos y tiempo.

Lee el registro que deja `ng build` (la tabla de «Initial chunk files» y
«Lazy chunk files» y la línea «Application bundle generation complete.
[N seconds]») y saca de él las cifras que importan al decidir: cuánto pesa lo
que todo visitante descarga antes de ver nada (bruto y transferido), cuántos
trozos perezosos hay y cuáles son los mayores, y cuánto tardó el build.

Las escribe en tres sitios: una línea en el registro del paso, un JSON para
compararlo entre ejecuciones (`--json`) y, cuando `$GITHUB_STEP_SUMMARY`
existe, un bloque Markdown en el resumen del flujo, al lado de la cobertura.

No hay umbral aquí a propósito: los presupuestos viven en `angular.json` y el
build ya falla con el primer aviso (`scripts-agent-ai/web-build.sh`). Esto
mide para que el número se vea en cada ejecución y no solo cuando se rompe.

Uso:
    .github/scripts/metricas_web.py --log RUTA [--json RUTA] [--mayores N]
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from dataclasses import asdict, dataclass
from pathlib import Path

ROW = re.compile(
    r"^(?P<file>\S+)?\s*\|\s*(?P<name>[^|]*?)\s*\|\s*(?P<raw>[\d.,]+\s*(?:bytes|kB|MB))\s*\|"
    r"\s*(?P<transfer>[\d.,]+\s*(?:bytes|kB|MB))\s*$"
)
HEADER = re.compile(r"^(?P<kind>Initial|Lazy) chunk files\s*\|")
DURATION = re.compile(r"Application bundle generation complete\. \[(?P<seconds>[\d.]+) seconds\]")
UNITS = {"bytes": 1, "kB": 1000, "MB": 1_000_000}


@dataclass(frozen=True)
class Chunk:
    """Una fila de la tabla de Angular, en bytes."""

    file: str
    name: str
    raw_bytes: int
    transfer_bytes: int


@dataclass(frozen=True)
class Metrics:
    """Lo que se publica: totales iniciales, trozos perezosos y duración."""

    initial_raw_bytes: int
    initial_transfer_bytes: int
    initial_files: int
    lazy_files: int
    lazy_raw_bytes: int
    largest_lazy: list[dict[str, object]]
    build_seconds: float | None


def to_bytes(text: str) -> int:
    """«534.00 kB» → 534000; «911 bytes» → 911 (las unidades de Angular son decimales)."""
    number, unit = text.replace(",", "").split()
    return round(float(number) * UNITS[unit])


def human(size: int) -> str:
    if size >= 1_000_000:
        return f"{size / 1_000_000:.2f} MB"
    if size >= 1000:
        return f"{size / 1000:.1f} kB"
    return f"{size} bytes"


def strip_ansi(text: str) -> str:
    return re.sub(r"\x1b\[[0-9;]*m", "", text)


def parse_log(text: str) -> Metrics:
    """Separa la tabla inicial de la perezosa y suma cada una; la fila «total» no cuenta dos veces."""
    initial: list[Chunk] = []
    lazy: list[Chunk] = []
    section: list[Chunk] | None = None
    for raw_line in strip_ansi(text).splitlines():
        line = raw_line.rstrip()
        header = HEADER.match(line)
        if header:
            section = initial if header.group("kind") == "Initial" else lazy
            continue
        if section is None:
            continue
        row = ROW.match(line)
        if not row:
            if line.strip():
                section = None  # la tabla acabó: lo que sigue es otra cosa
            continue
        name = row.group("name")
        if not row.group("file") or name.endswith("total"):
            continue  # fila de totales: se recalcula a partir de los ficheros
        section.append(Chunk(
            file=row.group("file"),
            name=name if name != "-" else "",
            raw_bytes=to_bytes(row.group("raw")),
            transfer_bytes=to_bytes(row.group("transfer")),
        ))
    if not initial:
        raise SystemExit("metricas-web: el registro no trae la tabla «Initial chunk files» de ng build")
    duration = DURATION.search(text)
    largest = sorted(lazy, key=lambda chunk: chunk.raw_bytes, reverse=True)
    return Metrics(
        initial_raw_bytes=sum(chunk.raw_bytes for chunk in initial),
        initial_transfer_bytes=sum(chunk.transfer_bytes for chunk in initial),
        initial_files=len(initial),
        lazy_files=len(lazy),
        lazy_raw_bytes=sum(chunk.raw_bytes for chunk in lazy),
        largest_lazy=[asdict(chunk) for chunk in largest],
        build_seconds=float(duration.group("seconds")) if duration else None,
    )


def one_line(metrics: Metrics) -> str:
    seconds = f"{metrics.build_seconds:.1f} s" if metrics.build_seconds is not None else "tiempo no registrado"
    return (
        f"métricas web: inicial {human(metrics.initial_raw_bytes)} "
        f"({human(metrics.initial_transfer_bytes)} transferidos, {metrics.initial_files} ficheros); "
        f"{metrics.lazy_files} trozos perezosos, {human(metrics.lazy_raw_bytes)}; build {seconds}"
    )


def markdown(metrics: Metrics, largest: int) -> str:
    seconds = f"{metrics.build_seconds:.1f} s" if metrics.build_seconds is not None else "—"
    lines = [
        "### Build web",
        "",
        "| Métrica | Valor |",
        "|---|---|",
        f"| Inicial (bruto) | {human(metrics.initial_raw_bytes)} en {metrics.initial_files} ficheros |",
        f"| Inicial (transferido estimado) | {human(metrics.initial_transfer_bytes)} |",
        f"| Trozos perezosos | {metrics.lazy_files} ({human(metrics.lazy_raw_bytes)} brutos) |",
        f"| Tiempo de build | {seconds} |",
    ]
    if metrics.largest_lazy and largest > 0:
        lines += ["", "| Trozo perezoso mayor | Bruto | Transferido |", "|---|---|---|"]
        for chunk in metrics.largest_lazy[:largest]:
            label = str(chunk["name"] or chunk["file"])
            lines.append(f"| `{label}` | {human(int(chunk['raw_bytes']))} | {human(int(chunk['transfer_bytes']))} |")
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--log", required=True, help="registro de `ng build` (la salida completa del comando)")
    parser.add_argument("--json", help="dónde dejar las métricas en JSON (opcional)")
    parser.add_argument("--mayores", type=int, default=5, help="cuántos trozos perezosos listar (5)")
    args = parser.parse_args(argv)

    try:
        text = Path(args.log).read_text(encoding="utf-8", errors="replace")
    except FileNotFoundError:
        raise SystemExit(f"metricas-web: no existe el registro {args.log}")
    metrics = parse_log(text)

    print(one_line(metrics))
    if args.json:
        payload = {**asdict(metrics), "largest_lazy": metrics.largest_lazy[: args.mayores]}
        Path(args.json).parent.mkdir(parents=True, exist_ok=True)
        Path(args.json).write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as handle:
            handle.write(markdown(metrics, args.mayores))
    return 0


if __name__ == "__main__":
    sys.exit(main())
