"""Crosses backend endpoints with frontend calls and classifies the gaps."""
from __future__ import annotations

import json
from dataclasses import dataclass

from .model import Call, Endpoint


@dataclass(frozen=True)
class Gap:
    """A frontend call with no matching backend route (production 404/405)."""

    call: Call
    reason: str  # "path" (nobody serves it) or "method" (served, wrong verb)


@dataclass(frozen=True)
class Report:
    broken_calls: list[Gap]      # frontend → backend mismatches (dangerous)
    unused_endpoints: list[Endpoint]  # backend routes nobody calls (informative)

    def ok(self) -> bool:
        return not self.broken_calls

    def to_dict(self) -> dict:
        return {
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
    n_broken = len(report.broken_calls)
    n_unused = len(report.unused_endpoints)
    lines.append(f"---\nrotas: {n_broken} · endpoints sin consumidor: {n_unused}")
    return "\n".join(lines)
