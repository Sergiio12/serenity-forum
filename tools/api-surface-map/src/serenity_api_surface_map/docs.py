"""Reads the endpoint tables of docs/API.md so the handbook can be checked
against the controllers.

The handbook is written for people, not for a parser, so a row may hold
several routes in shorthand:

    | POST   | `/threads/{id}/rename`, `/move`     | ...
    | GET    | `/notifications?page&size`, `…/unread-count` | ...
    | GET    | `/moderation/bans`, `POST /moderation/bans/{id}/lift` | ...
    | POST   | `/reports/bulk` `{ids, action, note}` | ...

Every code span of the second column is a route candidate unless it is a
body hint (`{…}`). A span may carry its own verb, override the row's. A
span that is not an absolute route (`/move`, `…/unread-count`) is resolved
against the previous span of the row in the two readings a reader would
try —as a sibling of its last segment and as a child— and the entry is
satisfied when any reading exists. Paths are relative to `/api`.
"""
from __future__ import annotations

import re
from dataclasses import dataclass

from .model import normalize_path

_VERB = r"(?:GET|POST|PUT|DELETE|PATCH)"
_ROW = re.compile(r"^\|\s*(" + _VERB + r"(?:\s*/\s*" + _VERB + r")*)\s*\|([^|]*)\|")
_SPAN = re.compile(r"`([^`]+)`")
_LEADING_VERB = re.compile(r"^(GET|POST|PUT|DELETE|PATCH)\s+(.*)$")


@dataclass(frozen=True)
class DocEntry:
    """One documented route: the verbs of its row and the paths it may mean."""

    methods: tuple[str, ...]
    candidates: tuple[str, ...]  # normalised absolute paths, first is the literal reading
    source: str                  # file:line

    def label(self) -> str:
        return self.candidates[0]


def parse_docs(text: str, source: str, known_paths: set[str] | None = None) -> list[DocEntry]:
    """Extracts every documented route of the handbook tables.

    ``known_paths`` (the backend routes) only helps to pick which reading of
    a shorthand span the next span of the same row is relative to.
    """
    known = known_paths or set()
    entries: list[DocEntry] = []
    for number, line in enumerate(text.splitlines(), start=1):
        row = _ROW.match(line)
        if row is None:
            continue
        row_methods = tuple(verb.strip() for verb in row.group(1).split("/"))
        previous: str | None = None
        for span in _SPAN.findall(row.group(2)):
            span = span.strip()
            if not span or span.startswith("{"):
                continue  # body hint, not a route
            methods = row_methods
            verb_match = _LEADING_VERB.match(span)
            if verb_match:
                methods = (verb_match.group(1),)
                span = verb_match.group(2).strip()
            # A span may still carry a trailing body hint: `/x {a, b}`.
            span = span.split(" ", 1)[0]
            candidates = _resolve(span, previous)
            if not candidates:
                continue
            previous = next((c for c in candidates if c in known), candidates[0])
            entries.append(DocEntry(methods=methods, candidates=tuple(candidates),
                                    source=f"{source}:{number}"))
    return entries


def _resolve(span: str, previous: str | None) -> list[str]:
    """Absolute readings of a span, relative to the previous one when needed."""
    if span.startswith("…") or span.startswith("..."):
        suffix = span.lstrip(".…")
        if previous is None:
            return []
        return _dedupe([normalize_path(previous + suffix)] + _siblings(previous, suffix))
    if not span.startswith("/"):
        return []
    literal = normalize_path("/api" + span)
    if previous is None:
        return [literal]
    return _dedupe([literal] + _siblings(previous, span) + [normalize_path(previous + span)])


def _siblings(previous: str, span: str) -> list[str]:
    """`/move` after `/threads/{id}/rename` means `/threads/{id}/move`;
    `/poll/close` after `/threads/{id}/poll/vote` means `/threads/{id}/poll/close`:
    the span replaces as many trailing segments as it brings, give or take one."""
    base = previous.split("/")
    depth = span.count("/")
    readings: list[str] = []
    for cut in range(1, min(depth + 1, len(base) - 2) + 1):
        readings.append(normalize_path("/".join(base[:-cut]) + span))
    return readings


def _dedupe(paths: list[str]) -> list[str]:
    seen: list[str] = []
    for path in paths:
        if path not in seen:
            seen.append(path)
    return seen

