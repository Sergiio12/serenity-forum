"""CLI: crosses the API surface of the Java backend and the Angular frontend.

    python3 -m tools.api-surface-map.cli [--json]

Exit 0 when every direct frontend call has its backend route; exit 1 with the
list of broken calls otherwise. Endpoints without a consumer are informative.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from .backend import scan_backend
from .frontend import scan_frontend
from .report import analyze, render_text

BACKEND_ROOT = Path("apps/api-java/src/main/java")
FRONTEND_ROOT = Path("apps/web-angular/src/app")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", default=".", help="repository root")
    parser.add_argument("--json", action="store_true", help="JSON output")
    args = parser.parse_args(argv)

    root = Path(args.root)
    backend_root, frontend_root = root / BACKEND_ROOT, root / FRONTEND_ROOT
    for needed in (backend_root, frontend_root):
        if not needed.is_dir():
            print(f"error: no encuentro {needed}", file=sys.stderr)
            return 2

    report = analyze(scan_backend(backend_root), scan_frontend(frontend_root))
    print(report.to_json() if args.json else render_text(report))
    return 0 if report.ok() else 1


if __name__ == "__main__":
    raise SystemExit(main())
