"""Crosses backend endpoints with frontend calls and classifies the gaps."""
from __future__ import annotations

import json
from dataclasses import dataclass

from .docs import DocEntry
from .model import Call, Endpoint


@dataclass(frozen=True)
class Gap:
    """A frontend call with no matching backend route (production 404/405)."""

    call: Call
    reason: str  # "path" (nobody serves it) or "method" (served, wrong verb)


@dataclass(frozen=True)
class DocsReport:
    """Handbook (docs/API.md) against the controllers."""

    undocumented: list[Endpoint]   # backend routes the handbook does not mention
    phantoms: list[DocEntry]       # handbook routes nobody serves

    def ok(self) -> bool:
        return not self.undocumented and not self.phantoms


@dataclass(frozen=True)
class Report:
    broken_calls: list[Gap]      # frontend → backend mismatches (dangerous)
    unused_endpoints: list[Endpoint]  # backend routes nobody calls (informative)
    docs: DocsReport | None = None    # handbook drift, when a handbook was given

    def ok(self) -> bool:
        return not self.broken_calls and (self.docs is None or self.docs.ok())

    def to_dict(self) -> dict:
        result = {
            "broken_calls": [
                {"method": g.call.method, "path": g.call.path,
                 "source": g.call.source, "reason": g.reason}
                for g in self.broken_calls
            ],
            "unused_endpoints": [
                {"method": e.method, "path": e.path, "source": e.source}
                for e in self.unused_endpoints
            ],
        }
        if self.docs is not None:
            result["undocumented"] = [
                {"method": e.method, "path": e.path, "source": e.source}
                for e in self.docs.undocumented
            ]
            result["phantoms"] = [
                {"methods": list(d.methods), "path": d.label(), "source": d.source}
                for d in self.docs.phantoms
            ]
        return result

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), indent=2, ensure_ascii=False)


def analyze(endpoints: list[Endpoint], calls: list[Call]) -> Report:
    """Deterministic crossing: dedup first, then classify every gap."""
    by_pair = {(e.method, e.path): e for e in endpoints}
    by_path: dict[str, set[str]] = {}
    for endpoint in endpoints:
        by_path.setdefault(endpoint.path, set()).add(endpoint.method)

    seen_calls: set[tuple[str, str]] = set()
    broken: list[Gap] = []
    for call in calls:
        key = (call.method, call.path)
        if key in seen_calls or key in by_pair:
            seen_calls.add(key)
            continue
        seen_calls.add(key)
        reason = "method" if call.path in by_path else "path"
        broken.append(Gap(call=call, reason=reason))

    called_pairs = {(c.method, c.path) for c in calls}
    unused = sorted(
        {pair: e for pair, e in by_pair.items() if pair not in called_pairs}.values(),
        key=lambda e: (e.path, e.method),
    )
    return Report(broken_calls=broken, unused_endpoints=unused)


def analyze_docs(endpoints: list[Endpoint], entries: list[DocEntry]) -> DocsReport:
    """Every served route must be in the handbook, and the handbook must not
    promise routes nobody serves. A handbook entry covers a route when any of
    its readings matches with one of the row's verbs."""
    served = {(e.method, e.path) for e in endpoints}
    covered: set[tuple[str, str]] = set()
    phantoms: list[DocEntry] = []
    for entry in entries:
        hits = {(method, path) for method in entry.methods for path in entry.candidates
                if (method, path) in served}
        if hits:
            covered |= hits
        else:
            phantoms.append(entry)
    undocumented = sorted(
        {(e.method, e.path): e for e in endpoints if (e.method, e.path) not in covered}.values(),
        key=lambda e: (e.path, e.method),
    )
    return DocsReport(undocumented=undocumented, phantoms=phantoms)


def render_text(report: Report) -> str:
    """Human-readable one-line-per-item rendering for the CLI."""
    lines: list[str] = []
    for gap in report.broken_calls:
        lines.append(
            f"ROTA    {gap.call.method:6s} {gap.call.path}  ({gap.reason})  ← {gap.call.source}"
        )
    for endpoint in report.unused_endpoints:
        lines.append(
            f"sin uso {endpoint.method:6s} {endpoint.path}  ← {endpoint.source}"
        )
    summary = (f"rotas: {len(report.broken_calls)}"
               f" · endpoints sin consumidor: {len(report.unused_endpoints)}")
    if report.docs is not None:
        for endpoint in report.docs.undocumented:
            lines.append(
                f"SIN DOCUMENTAR {endpoint.method:6s} {endpoint.path}  ← {endpoint.source}",
            )
        for entry in report.docs.phantoms:
            lines.append(
                f"FANTASMA {'/'.join(entry.methods):6s} {entry.label()}  ← {entry.source}"
            )
        summary += (f" · sin documentar: {len(report.docs.undocumented)}"
                    f" · fantasmas: {len(report.docs.phantoms)}")
    lines.append(f"---\n{summary}")
    return "\n".join(lines)
