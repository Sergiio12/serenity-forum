"""Línea de órdenes del doctor: una sola orden, cero sorpresas.

`serenity-doctor` sin argumentos recorre los frentes pasivos-legibles
(entorno, migraciones, configuración, artefactos, paquete offline). Los frentes que miden el
mundo exterior son optativos: ``--ports`` toma los puertos, ``--live URL``
llama a la API si está encendida.

Códigos de salida: ``0`` sin fallos (avisos e informativos incluidos), ``1``
al menos un fallo que arreglar antes de seguir, ``2`` uso incorrecto.
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

from serenity_doctor import __version__, checks, model


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="serenity-doctor",
        description="Diagnóstico integral del entorno de Serenity Forum.",
    )
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    parser.add_argument("--repo", default=".", metavar="RUTA",
                        help="raíz del repositorio (por defecto: el directorio actual)")
    parser.add_argument("--ports", action="store_true",
                        help="comprueba que 8080 y 4200 están libres")
    parser.add_argument("--live", metavar="URL",
                        help="llama a /api/health y /api/site de esa URL (p. ej. http://localhost:8080)")
    parser.add_argument("--format", choices=["text", "json"], default="text",
                        help="texto para personas, json para encadenar en CI")
    return parser


def _libs_dir() -> Path:
    """La misma carpeta que scripts-agent-ai/lib.sh: SERENITY_LIBS o ~/.m2/serenity."""
    return Path(os.environ.get("SERENITY_LIBS") or Path.home() / ".m2" / "serenity") / "libs"


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    repo = Path(args.repo).resolve()
    if not repo.is_dir():
        print(f"Error: {repo} no es un directorio. Pasa --repo con la raíz del proyecto.",
              file=sys.stderr)
        return 2

    sections: list[model.Section] = [
        checks.check_environment(),
        checks.check_migrations(repo),
        checks.check_config(repo),
        checks.check_build_artifacts(repo),
        checks.check_offline_bundle(repo, _libs_dir()),
    ]
    if args.ports:
        sections.append(checks.check_ports([8080, 4200]))
    if args.live:
        sections.append(checks.check_live(args.live))

    worst = model.worst_of(sections)
    output = model.render_json(sections, worst) if args.format == "json" \
        else model.render_text(sections, worst)
    print(output)
    return 1 if worst == model.Status.FAIL else 0


if __name__ == "__main__":
    sys.exit(main())
