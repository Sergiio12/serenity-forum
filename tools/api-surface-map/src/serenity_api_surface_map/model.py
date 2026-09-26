"""Shared model for the api-surface-map tool: endpoints and calls."""
from __future__ import annotations

import re
from dataclasses import dataclass

_VAR_SEGMENT = re.compile(r"\{[^}/]*\}|\$\{[^}]*\}")


@dataclass(frozen=True)
class Endpoint:
    """One HTTP route exposed by the Java backend."""

    method: str  # uppercase HTTP verb
    path: str    # normalised: variable segments reduced to {}
    source: str  # file:line where it was found


@dataclass(frozen=True)
class Call:
    """One HTTP call performed by the Angular frontend."""

    method: str  # uppercase HTTP verb
    path: str    # normalised: variable segments reduced to {}
    source: str  # file:line where it was found


def normalize_path(raw: str) -> str:
    """Reduces {id} (Spring) and ${id} (TS templates) to a plain {} segment."""
    raw = raw.strip().split("?", 1)[0]  # query string never distinguishes a route
    normalized = _VAR_SEGMENT.sub("{}", raw)
    # Collapse duplicate slashes, keep the leading one, drop the trailing one.
    normalized = re.sub(r"/{2,}", "/", normalized)
    if len(normalized) > 1 and normalized.endswith("/"):
        normalized = normalized[:-1]
    return normalized
