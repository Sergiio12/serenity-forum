"""`serenity-a11y-audit` — auditor estático de contraste del tema del foro.

    python3 -m serenity_a11y_audit [check] [--policy RUTA] [--format json]
    python3 -m serenity_a11y_audit fields [--templates DIR]

`check` evalúa el contraste de la política; `fields` busca en las plantillas
de la SPA campos de formulario sin nombre accesible.

Códigos de salida: 0 todo en regla, 1 hay pares por debajo de AA (o la
política está caducada) o campos sin nombre, 2 uso incorrecto (política o
directorio inexistentes, JSON roto).
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from serenity_a11y_audit.audit import Policy, run_audit
from serenity_a11y_audit.fields import scan_fields
from serenity_a11y_audit.report import json_report, text_report

DESCRIPTION = (
    "Auditoría de contraste WCAG AA de los tokens del tema (light y dark) "
    "a partir de la política de pares declarada en .a11y-audit.json."
)


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog="serenity-a11y-audit", description=DESCRIPTION)
    parser.add_argument(
        "command",
        nargs="?",
        default="check",
        choices=["check", "fields"],
        help="check (por defecto): evalúa la política; fields: campos sin nombre accesible",
    )
    parser.add_argument(
        "--policy",
        default=".a11y-audit.json",
        help="ruta de la política (por defecto, la del repositorio)",
    )
    parser.add_argument("--format", choices=["text", "json"], default="text")
    parser.add_argument(
        "--templates",
        default="apps/web-angular/src/app",
        help="raíz de las plantillas que revisa `fields` (por defecto, la SPA del repositorio)",
    )
    return parser


def run_fields(root: Path) -> int:
    if not root.is_dir():
        print(f"no existe el directorio de plantillas: {root}", file=sys.stderr)
        return 2
    findings = scan_fields(root)
    for finding in findings:
        print(finding)
    print(f"Campos, botones o diálogos sin nombre accesible: {len(findings)} (en {root}).")
    return 1 if findings else 0


def main(argv: list[str] | None = None) -> int:
    args = build_parser().parse_args(argv)
    if args.command == "fields":
        return run_fields(Path(args.templates))
    policy_path = Path(args.policy)
    if not policy_path.exists():
        print(f"no existe la política: {policy_path}", file=sys.stderr)
        return 2
    try:
        policy = Policy.load(policy_path)
    except (json.JSONDecodeError, KeyError, TypeError, ValueError) as exc:
        print(f"política inválida ({policy_path}): {exc}", file=sys.stderr)
        return 2
    missing = [styles for styles in policy.styles if not (policy_path.parent / styles).exists()]
    if missing:
        print("ficheros de estilos declarados que no existen: "
              + ", ".join(missing), file=sys.stderr)
        return 2

    findings = run_audit(policy, policy_path.parent)
    output = json_report(findings) if args.format == "json" else text_report(findings)
    print(output)
    return 1 if any(f.severity == "fail" for f in findings) else 0


if __name__ == "__main__":
    raise SystemExit(main())
