"""Hallazgos del diagnóstico y su render."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from enum import Enum


class Status(str, Enum):
    """Severidades ordenadas: el peor hallazgo decide el código de salida."""

    OK = "ok"
    INFO = "info"
    WARN = "warn"
    FAIL = "fail"

    def worse(self, other: Status) -> Status:
        order = [Status.OK, Status.INFO, Status.WARN, Status.FAIL]
        return self if order.index(self) >= order.index(other) else other


@dataclass(slots=True)
class Finding:
    """Un resultado y su arreglo."""

    name: str
    status: Status
    detail: str
    remedy: str | None = None

    @classmethod
    def ok(cls, name: str, detail: str) -> Finding:
        return cls(name=name, status=Status.OK, detail=detail)

    @classmethod
    def info(cls, name: str, detail: str) -> Finding:
        return cls(name=name, status=Status.INFO, detail=detail)

    @classmethod
    def warn(cls, name: str, detail: str, remedy: str) -> Finding:
        return cls(name=name, status=Status.WARN, detail=detail, remedy=remedy)

    @classmethod
    def fail(cls, name: str, detail: str, remedy: str) -> Finding:
        return cls(name=name, status=Status.FAIL, detail=detail, remedy=remedy)

    def to_json(self) -> dict[str, str | None]:
        return {
            "name": self.name,
            "status": self.status.value,
            "detail": self.detail,
            "remedy": self.remedy,
        }


@dataclass(slots=True)
class Section:
    """Un frente del diagnóstico (entorno, migraciones, …)."""

    title: str
    findings: list[Finding] = field(default_factory=list)

    @property
    def worst(self) -> Status:
        result = Status.OK
        for finding in self.findings:
            result = result.worse(finding.status)
        return result


_MARKS = {
    Status.OK: "✔",
    Status.INFO: "ℹ",
    Status.WARN: "▲",
    Status.FAIL: "✘",
}


def render_text(sections: list[Section], worst: Status) -> str:
    lines: list[str] = []
    for section in sections:
        lines.append(f"== {section.title} ==")
        for finding in section.findings:
            mark = _MARKS[finding.status]
            lines.append(f"  {mark} {finding.name}: {finding.detail}")
            if finding.remedy:
                lines.append(f"      → {finding.remedy}")
        lines.append("")
    verdict = {
        Status.OK: "Todo en orden. Puedes arrancar sin miedo.",
        Status.INFO: "Todo en orden; las notas informativas son solo contexto.",
        Status.WARN: "Hay avisos que repasar; el foro arrancaría, con matices.",
        Status.FAIL: "Hay problemas que arreglar antes de seguir.",
    }
    lines.append(f"Veredicto: {verdict[worst]}")
    return "\n".join(lines)


def render_json(sections: list[Section], worst: Status) -> str:
    payload = {
        "worst": worst.value,
        "sections": [
            {
                "title": section.title,
                "worst": section.worst.value,
                "findings": [finding.to_json() for finding in section.findings],
            }
            for section in sections
        ],
    }
    return json.dumps(payload, ensure_ascii=False, indent=2)


def worst_of(sections: list[Section]) -> Status:
    result = Status.OK
    for section in sections:
        result = result.worse(section.worst)
    return result
