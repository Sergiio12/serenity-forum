"""Scans the Spring controllers and extracts every @*Mapping route."""
from __future__ import annotations

import re
from pathlib import Path

from .model import Endpoint, normalize_path

_CLASS_MAPPING = re.compile(r'@RequestMapping\(\s*(?:value\s*=\s*)?"([^"]*)"')
_METHOD_MAPPING = re.compile(
    # Fully-qualified annotations appear too: @org.springframework...DeleteMapping
    r"@(?:[\w]+\.)*(Get|Post|Put|Delete|Patch)Mapping"
    r'(?:\(\s*(?:value\s*=\s*)?(?:\{\s*)?"([^"]*)")?'
)


def parse_controller(text: str, source: str) -> list[Endpoint]:
    """Extracts the routes of one controller file (class + method mappings)."""
    class_match = _CLASS_MAPPING.search(text)
    # Without a class prefix only absolute method mappings (/api/…) are routes:
    # a bare @GetMapping on such a class would be "/" and is not ours.
    base = class_match.group(1) if class_match else ""
    endpoints: list[Endpoint] = []
    for method_match in _METHOD_MAPPING.finditer(text):
        verb = method_match.group(1).upper()
        sub = method_match.group(2) or ""
        if not class_match and not sub.startswith("/api"):
            continue
        line = text.count("\n", 0, method_match.start()) + 1
        endpoints.append(Endpoint(
            method=verb,
            path=normalize_path(base + (sub if sub.startswith("/") or not sub else "/" + sub)),
            source=f"{source}:{line}",
        ))
    return endpoints


def scan_backend(root: Path) -> list[Endpoint]:
    """Walks the java sources and collects every controller route."""
    endpoints: list[Endpoint] = []
    for path in sorted(root.rglob("*Controller.java")):
        endpoints += parse_controller(
            path.read_text(encoding="utf-8"),
            str(path.relative_to(root)),
        )
    return endpoints
