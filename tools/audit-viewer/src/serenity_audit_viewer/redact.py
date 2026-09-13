"""Reglas de anonimización del detalle de los eventos.

Un registro de seguridad de un foro de salud mental es material sensible: quien
audita necesita ver *qué pasó*, no necesariamente *con quién*. Estas reglas
tapan lo que identifica a una persona —correo, IP, teléfono, tokens, códigos de
invitación— sin tocar el resto del texto, y son las mismas que aplica la
exportación cuando se pide ``--redact``.
"""

from __future__ import annotations

import re
from dataclasses import dataclass

__all__ = ["RULES", "Rule", "RuleHit", "hits", "redact_text"]


@dataclass(frozen=True)
class Rule:
    """Una regla de anonimización: qué busca y por qué se tapa."""

    name: str
    pattern: re.Pattern[str]
    replacement: str
    why: str


@dataclass(frozen=True)
class RuleHit:
    """Una coincidencia concreta, para informar de qué se tapó."""

    rule: str
    original: str

    def __str__(self) -> str:
        return f"{self.rule}: {self.original}"


#: El orden importa: los tokens y JWT primero (pueden contener cifras y letras
#: que parecerían códigos) y las cifras largas al final.
RULES: tuple[Rule, ...] = (
    Rule(
        name="correo",
        pattern=re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+"),
        replacement="<correo>",
        why="identifica a la persona por su dirección",
    ),
    Rule(
        name="token",
        pattern=re.compile(r"\beyJ[\w-]{5,}\.[\w-]{5,}\.[\w-]{5,}\b|\bBearer\s+[\w.-]{12,}", re.IGNORECASE),
        replacement="<token>",
        why="una credencial reutilizable no debe quedar en un informe",
    ),
    Rule(
        name="ip",
        pattern=re.compile(
            r"\b(?:\d{1,3}\.){3}\d{1,3}\b"                      # IPv4
            r"|\b[0-9a-f]{1,4}(?::[0-9a-f]{0,4})*::[0-9a-f]{0,4}(?::[0-9a-f]{1,4})*\b"  # IPv6 comprimida
            r"|\b(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}\b",           # IPv6 completa
            re.IGNORECASE,
        ),
        replacement="<ip>",
        why="la IP es dato personal y además identifica el domicilio",
    ),
    Rule(
        name="codigo_invitacion",
        pattern=re.compile(r"\b[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}\b"),
        replacement="<código>",
        why="un código vivo permitiría entrar al foro",
    ),
    Rule(
        name="cifra_larga",
        pattern=re.compile(r"\b\d{9,}\b"),
        replacement="<número>",
        why="teléfonos, documentos y números de historia clínica",
    ),
)


def redact_text(text: str) -> str:
    """Devuelve ``text`` con los datos personales tapados."""
    if not text:
        return text
    for rule in RULES:
        text = rule.pattern.sub(rule.replacement, text)
    return text


def hits(text: str) -> list[RuleHit]:
    """Qué habría que tapar en ``text``, sin taparlo: sirve para avisar."""
    return [
        RuleHit(rule.name, match.group(0))
        for rule in RULES
        for match in rule.pattern.finditer(text or "")
    ]
