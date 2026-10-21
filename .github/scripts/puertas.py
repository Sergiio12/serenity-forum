#!/usr/bin/env python3
"""Comprueba que las puertas de calidad están cableadas de verdad.

Una puerta hueca es peor que ninguna: deja en verde algo que nadie ha mirado.
Esta comprobación no ejecuta las puertas (eso lo hace `make check`); mira que
el cableado entre el `Makefile`, el flujo de CI y las herramientas no tenga
agujeros silenciosos:

  1. Todo trabajo de `ci.yml` cuelga del resumen (`resumen.needs`). Un trabajo
     fuera de esa lista puede fallar sin que el veredicto lo cuente.
  2. Todo `make <objetivo>` que ejecuta la CI es también requisito de
     `make check`, salvo los que se declaran aquí como exclusivos de la CI.
  3. Toda herramienta de Python de `tools/` con carpeta `tests/` aparece en
     `make tools-test`.
  4. Los trabajos de la CI que pueden saltarse una comprobación cuando falta la
     herramienta (lints, smoke de PostgreSQL) o dar por bueno un paquete offline
     desfasado (`bootstrap-deps.sh`) llevan `TOOLS_STRICT`, y el que compila
     Rust `AUDIT_RS_STRICT`.

Sin dependencias: el YAML del flujo se lee con expresiones regulares porque su
forma es la del propio repositorio (claves de trabajo a dos espacios, `needs`
como lista con guiones), no YAML arbitrario. Si alguien reescribe el flujo en
otra forma, el script lo dirá en lugar de callarse: no encontrar trabajos o no
encontrar el resumen es un fallo, no un «nada que comprobar».

Uso:
    .github/scripts/puertas.py [--root RUTA]
"""

from __future__ import annotations

import argparse
import os
import re
import sys
from pathlib import Path

WORKFLOW = ".github/workflows/ci.yml"
MAKEFILE = "Makefile"
TOOLS = "tools"
SUMMARY_JOB = "resumen"

# Objetivos que la CI ejecuta y que no tienen por qué estar en `make check`:
# ninguno hoy. Si algún día hace falta uno (por ejemplo, un objetivo que solo
# tiene sentido con secretos del runner), se añade aquí con su motivo al lado.
CI_ONLY_TARGETS: frozenset[str] = frozenset()

JOB_KEY = re.compile(r"^  ([a-z][a-z0-9-]*):\s*$")
MAKE_CALL = re.compile(r"run:\s*make\s+([a-z][a-z0-9-]+)")
TOOLS_TEST_LINE = re.compile(r"unittest discover -s tools/([a-z0-9-]+)")


def read(root: Path, relative: str) -> str:
    path = root / relative
    if not path.is_file():
        raise SystemExit(f"puertas: no existe {relative}")
    return path.read_text(encoding="utf-8")


def workflow_jobs(text: str) -> dict[str, str]:
    """Clave de cada trabajo → su bloque de texto (hasta el siguiente trabajo)."""
    jobs: dict[str, str] = {}
    lines = text.splitlines()
    try:
        start = next(i for i, line in enumerate(lines) if line.strip() == "jobs:")
    except StopIteration as error:
        raise SystemExit("puertas: ci.yml no tiene una sección jobs:") from error
    current: str | None = None
    chunk: list[str] = []
    for line in lines[start + 1:]:
        match = JOB_KEY.match(line)
        if match:
            if current is not None:
                jobs[current] = "\n".join(chunk)
            current, chunk = match.group(1), []
        else:
            chunk.append(line)
    if current is not None:
        jobs[current] = "\n".join(chunk)
    if not jobs:
        raise SystemExit("puertas: ci.yml no declara ningún trabajo (¿ha cambiado la forma del fichero?)")
    return jobs


def needs_of(block: str) -> list[str]:
    """Los elementos de la lista `needs:` del bloque (forma `- nombre`)."""
    names: list[str] = []
    inside = False
    for line in block.splitlines():
        stripped = line.strip()
        if stripped == "needs:":
            inside = True
            continue
        if inside:
            if stripped.startswith("- "):
                names.append(stripped[2:].strip())
                continue
            if stripped and not stripped.startswith("#"):
                break
    return names


def make_check_prerequisites(text: str) -> set[str]:
    """Los requisitos de `check:` del Makefile, con sus continuaciones de línea."""
    lines = text.splitlines()
    try:
        start = next(i for i, line in enumerate(lines) if line.startswith("check:"))
    except StopIteration as error:
        raise SystemExit("puertas: el Makefile no tiene objetivo check:") from error
    collected = lines[start][len("check:"):]
    index = start
    while collected.rstrip().endswith("\\"):
        collected = collected.rstrip()[:-1]
        index += 1
        collected += " " + lines[index]
    collected = collected.split("##", 1)[0]
    return set(collected.split())


def python_tools_with_tests(root: Path) -> set[str]:
    base = root / TOOLS
    return {
        child.name
        for child in sorted(base.iterdir())
        if (child / "tests").is_dir() and (child / "pyproject.toml").is_file()
    }


def check(root: Path) -> list[str]:
    problems: list[str] = []
    workflow = read(root, WORKFLOW)
    makefile = read(root, MAKEFILE)
    jobs = workflow_jobs(workflow)

    # 1. Todo trabajo cuelga del resumen.
    if SUMMARY_JOB not in jobs:
        raise SystemExit(f"puertas: ci.yml no tiene el trabajo {SUMMARY_JOB}")
    needs = set(needs_of(jobs[SUMMARY_JOB]))
    for job in jobs:
        if job != SUMMARY_JOB and job not in needs:
            problems.append(
                f"el trabajo «{job}» de ci.yml no está en needs de «{SUMMARY_JOB}»: "
                "podría fallar sin que el veredicto lo cuente"
            )
    for name in sorted(needs - set(jobs)):
        problems.append(f"«{SUMMARY_JOB}» necesita un trabajo que no existe: «{name}»")

    # 2. Todo `make` de la CI es requisito de `make check`.
    prerequisites = make_check_prerequisites(makefile)
    for target in sorted(set(MAKE_CALL.findall(workflow)) - prerequisites - CI_ONLY_TARGETS):
        problems.append(
            f"la CI ejecuta «make {target}» pero no es requisito de «make check»: "
            "en local esa puerta no existe"
        )

    # 3. Toda herramienta con tests está en tools-test.
    tested = set(TOOLS_TEST_LINE.findall(makefile))
    for tool in sorted(python_tools_with_tests(root) - tested):
        problems.append(f"tools/{tool} tiene tests pero «make tools-test» no los ejecuta")

    # 4. Los modos estrictos están puestos donde hace falta.
    for job, block in jobs.items():
        calls = set(MAKE_CALL.findall(block))
        strict_needed = calls & {"tools-lint", "lint-sh", "nginx-check", "postgres-smoke", "postgres-migrate"} \
            or "bootstrap-deps.sh" in block
        if strict_needed and "TOOLS_STRICT" not in block:
            problems.append(f"el trabajo «{job}» ejecuta comprobaciones que se saltan sin TOOLS_STRICT=1")
        if calls & {"audit-rs-lint", "audit-rs-test"} and "AUDIT_RS_STRICT" not in block:
            problems.append(f"el trabajo «{job}» ejecuta el módulo Rust sin AUDIT_RS_STRICT=1")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--root", type=Path, default=Path.cwd(), help="raíz del repositorio")
    args = parser.parse_args(argv)
    problems = check(args.root.resolve())
    if problems:
        for problem in problems:
            print(f"::error::{problem}" if "GITHUB_ACTIONS" in os.environ else f"✖ {problem}")
        return 1
    print("Puertas de calidad cableadas: todos los trabajos cuelgan del resumen, "
          "todo make de la CI está en make check y todas las herramientas con tests se ejecutan.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
