"""CLI: crosses the API surface of the Java backend and the Angular frontend.

    python3 -m tools.api-surface-map.cli [--json]

Exit 0 when every direct frontend call has its backend route and the handbook
(docs/API.md) matches the controllers; exit 1 with the list of broken calls,
undocumented routes and phantom entries otherwise. Endpoints without a
consumer are informative.
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from .backend import scan_backend
from .docs import parse_docs
from .frontend import scan_frontend
from .report import Report, analyze, analyze_docs, render_text

BACKEND_ROOT = Path("apps/api-java/src/main/java")
FRONTEND_ROOT = Path("apps/web-angular/src/app")
DOCS_FILE = Path("docs/API.md")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", default=".", help="repository root")
    parser.add_argument("--json", action="store_true", help="JSON output")
    parser.add_argument("--docs", default=None,
                        help=f"handbook to check against the controllers (relative to --root; "
                             f"by default {DOCS_FILE} when it exists; '' to skip)")
    args = parser.parse_args(argv)

    root = Path(args.root)
    backend_root, frontend_root = root / BACKEND_ROOT, root / FRONTEND_ROOT
    for needed in (backend_root, frontend_root):
        if not needed.is_dir():
            print(f"error: no encuentro {needed}", file=sys.stderr)
            return 2

    endpoints = scan_backend(backend_root)
    report = analyze(endpoints, scan_frontend(frontend_root))
    docs_name = str(DOCS_FILE) if args.docs is None and (root / DOCS_FILE).is_file() else args.docs
    if docs_name:
        docs_file = root / docs_name
        if not docs_file.is_file():
            print(f"error: no encuentro {docs_file}", file=sys.stderr)
            return 2
        served_paths = {e.path for e in endpoints}
        entries = parse_docs(docs_file.read_text(encoding="utf-8"), docs_name, served_paths)
        docs_report = analyze_docs(endpoints, entries)
        report = Report(report.broken_calls, report.unused_endpoints, docs_report)
    print(report.to_json() if args.json else render_text(report))
    return 0 if report.ok() else 1


if __name__ == "__main__":
    raise SystemExit(main())
