"""Informe legible del auditor: una línea por par×tema, y JSON para máquinas."""

from __future__ import annotations

import json

from serenity_a11y_audit.audit import Finding

_MARK = {"info": "·", "fail": "✘"}


def summary_lines(findings: list[Finding]) -> list[str]:
    fails = [f for f in findings if f.severity == "fail"]
    computed = [f for f in findings if f.ratio is not None and f.severity == "info"]
    skipped = [f for f in findings if f.ratio is None and f.severity == "info"]
    lines = []
    lines.append(
        f"Pares evaluados: {len(computed)} cumplen · {len(skipped)} no computables · "
        f"{len(fails)} por debajo de AA"
    )
    worst = min((f.ratio for f in computed if f.ratio is not None), default=None)
    if worst is not None:
        lines.append(f"El par más ajustado ronda {worst:.2f}:1.")
    return lines


def text_report(findings: list[Finding]) -> str:
    lines = summary_lines(findings)
    lines.append("")
    for finding in findings:
        if finding.severity == "fail" and finding.fg == "-":
            # Hallazgo global (p.ej. política caducada): el detalle ES el mensaje.
            lines.append(f"{_MARK[finding.severity]} {finding.detail}")
        elif finding.severity == "fail":
            ratio = f"{finding.ratio:.2f}:1" if finding.ratio is not None else "s/ratio"
            lines.append(
                f"{_MARK[finding.severity]} [{finding.theme}] {finding.fg} sobre {finding.bg}: "
                f"{ratio} (suelo {finding.minimum}:1) — {finding.context or finding.detail}"
                + (f" [{finding.detail}]" if finding.ratio is None else "")
            )
    infos = [f for f in findings if f.severity == "info" and f.ratio is None]
    if infos:
        lines.append("")
        lines.append("No computables estáticamente (info):")
        for finding in infos:
            lines.append(f"  · [{finding.theme}] {finding.fg}/{finding.bg}: {finding.detail}")
    lines.append("")
    if any(f.severity == "fail" for f in findings):
        lines.append("Contraste insuficiente: sube el tono o documenta la excepción "
                     "en .a11y-audit.json.")
    else:
        lines.append("El contraste del tema cumple la política WCAG AA.")
    return "\n".join(lines)


def json_report(findings: list[Finding]) -> str:
    payload = [
        {
            "severity": finding.severity,
            "theme": finding.theme,
            "fg": finding.fg,
            "bg": finding.bg,
            "ratio": finding.ratio,
            "minimum": finding.minimum,
            "context": finding.context,
            "detail": finding.detail,
        }
        for finding in findings
    ]
    return json.dumps({"findings": payload, "ok": not any(f.severity == "fail" for f in findings)},
                      ensure_ascii=False, indent=2)
