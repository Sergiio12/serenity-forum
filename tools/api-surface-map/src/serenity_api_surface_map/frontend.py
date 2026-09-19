"""Scans the Angular sources and extracts every direct this.http.* call."""
from __future__ import annotations

import re
from pathlib import Path

from .model import Call, normalize_path

# this.http.get<T>(`/api/x/${y}`) / this.http.post('/api/x') — generic arg
# optional, template literal or plain string, all on the opening line(s).
_HTTP_CALL = re.compile(
    r"\bthis\.http\s*\.\s*(get|post|put|delete|patch)\s*(?:<(?:[^<>]|<[^<>]*>)*>)?\(\s*"
    r"([`'\"])(.*?)\2",
    re.DOTALL,
)


def parse_calls(text: str, source: str) -> list[Call]:
    """Extracts the /api calls of one TypeScript file.

    Only whole literal/template URLs are crossable statically: a literal that
    ends right before a `+` concatenation (e.g. '/api/forums/' + slug) is a
    fragment — skipped and documented in the README.
    """
    calls: list[Call] = []
    for match in _HTTP_CALL.finditer(text):
        raw = match.group(3)
        if not raw.startswith("/api"):
            continue
        if text[match.end():].lstrip().startswith("+"):
            continue
        line = text.count("\n", 0, match.start()) + 1
        calls.append(Call(
            method=match.group(1).upper(),
            path=normalize_path(raw),
            source=f"{source}:{line}",
        ))
    return calls


def scan_frontend(root: Path) -> list[Call]:
    """Walks the Angular sources (specs excluded) and collects /api calls."""
    calls: list[Call] = []
    for path in sorted(root.rglob("*.ts")):
        if path.name.endswith(".spec.ts"):
            continue
        calls += parse_calls(
            path.read_text(encoding="utf-8"),
            str(path.relative_to(root)),
        )
    return calls
