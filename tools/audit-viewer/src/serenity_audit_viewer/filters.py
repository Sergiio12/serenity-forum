"""Filtros de la consola, en una sola sintaxis para la línea de órdenes y la ventana.

    actor:admin          eventos de ese miembro (subcadena, sin distinguir mayúsculas)
    action:login_failed  eventos de ese código, o de cualquier código que lo contenga
    category:auth        área funcional (auth, access, moderation, admin, content, otras)
    severity>=warning    umbral de gravedad (info, notice, warning, critical)
    id:142               un evento concreto
    since:2026-09-01     desde esa fecha (o instante ISO-8601), incluida
    until:2026-09-10     hasta esa fecha, incluido el día completo
    "texto libre"        busca en miembro, acción y detalle

Los campos que admiten varias apariciones se acumulan con **Y**: ``actor:a
actor:b`` no devuelve nada, porque ningún evento pertenece a los dos a la vez.
Se admiten los nombres en español (``accion:``, ``gravedad>=``, ``miembro:``,
``area:``, ``desde:``, ``hasta:``). La expresión se parte con las reglas del
shell, así que los valores con espacios se entrecomillan.
"""

from __future__ import annotations

import datetime as dt
import re
import shlex
from dataclasses import dataclass, field

from .model import SEVERITIES, AuditEvent, parse_instant, severities_at_least

__all__ = ["CATEGORIES", "FilterError", "FilterSpec", "parse"]

#: Áreas válidas, para avisar de un filtro mal escrito en vez de no devolver nada.
CATEGORIES = ("auth", "access", "moderation", "admin", "content", "otras")

#: Claves admitidas → campo de :class:`FilterSpec`.
_KEYS = {
    "actor": "actors",
    "miembro": "actors",
    "action": "actions",
    "accion": "actions",
    "text": "texts",
    "texto": "texts",
    "category": "category",
    "area": "category",
    "severity": "severities",
    "gravedad": "severities",
    "id": "identifier",
    "since": "since",
    "desde": "since",
    "until": "until",
    "hasta": "until",
}

#: Claves que se acumulan: pueden aparecer varias veces y se combinan con Y.
_REPEATABLE = ("actors", "actions", "texts")

#: La gravedad se escribe con umbral: ``severity>=warning``.
_SEVERITY_TOKEN = re.compile(r"^(?:severity|gravedad)\s*(>=|=>|>|:|=)\s*(\S+)$", re.IGNORECASE)


class FilterError(ValueError):
    """La expresión de filtro no se puede interpretar."""


@dataclass(frozen=True)
class FilterSpec:
    """Un filtro ya interpretado, aplicable a cualquier colección de eventos."""

    actors: tuple[str, ...] = ()
    actions: tuple[str, ...] = ()
    texts: tuple[str, ...] = ()
    category: str = ""
    severities: tuple[str, ...] = ()
    since: dt.datetime | None = None
    until: dt.datetime | None = None
    identifier: int | None = None
    raw: str = field(default="", compare=False)

    # ── Aplicación ──────────────────────────────────────────────────────────
    def matches(self, event: AuditEvent) -> bool:
        """¿Pasa este evento el filtro?"""
        if not _contains_all(event.actor, self.actors):
            return False
        if not _contains_all(event.action, self.actions):
            return False
        haystack = f"{event.actor} {event.action} {event.detail}"
        if not _contains_all(haystack, self.texts):
            return False
        if self.category and event.category != self.category:
            return False
        if self.severities and event.severity not in self.severities:
            return False
        if self.identifier is not None and event.id != self.identifier:
            return False
        if self.since and event.created_at < self.since:
            return False
        return not (self.until and event.created_at > self.until)

    def apply(self, events: list[AuditEvent]) -> list[AuditEvent]:
        """Devuelve los eventos que pasan el filtro, en el mismo orden."""
        return [event for event in events if self.matches(event)]

    # ── Presentación ────────────────────────────────────────────────────────
    @property
    def is_empty(self) -> bool:
        """¿No filtra nada?"""
        return (
            not any((self.actors, self.actions, self.texts, self.severities, self.category))
            and self.identifier is None
            and self.since is None
            and self.until is None
        )

    def describe(self) -> str:
        """Resumen legible del filtro, para la barra de estado."""
        if self.is_empty:
            return "sin filtro"
        parts = [f"miembro≈{value}" for value in self.actors]
        parts += [f"acción≈{value}" for value in self.actions]
        if self.category:
            parts.append(f"área={self.category}")
        if self.severities:
            parts.append(f"gravedad≥{self.severities[0]}")
        if self.identifier is not None:
            parts.append(f"id={self.identifier}")
        if self.since:
            parts.append(f"desde {self.since:%Y-%m-%d %H:%M}")
        if self.until:
            parts.append(f"hasta {self.until:%Y-%m-%d %H:%M}")
        parts += [f"texto≈{value}" for value in self.texts]
        return " · ".join(parts)


def parse(expression: str) -> FilterSpec:
    """Interpreta una expresión de filtro; lanza :class:`FilterError` si no encaja."""
    if not expression or not expression.strip():
        return FilterSpec()

    collected: dict[str, list[object]] = {}
    words: list[str] = []
    for token in _tokenize(expression):
        threshold = _SEVERITY_TOKEN.match(token)
        if threshold:
            collected.setdefault("severities", []).append(_severities(threshold.group(2), token))
            continue
        key, separator, value = token.partition(":")
        field_name = _KEYS.get(key.strip().lower())
        if separator and field_name:
            collected.setdefault(field_name, []).append(_value(field_name, value, token))
        else:
            words.append(token)

    if words:
        collected.setdefault("texts", []).append(" ".join(words))

    values: dict[str, object] = {}
    for name, items in collected.items():
        if name in _REPEATABLE:
            values[name] = tuple(str(item) for item in items)
        elif len(items) > 1:
            raise FilterError(f"el filtro '{name}' solo se puede indicar una vez")
        else:
            values[name] = items[0]

    since, until = values.get("since"), values.get("until")
    if isinstance(since, dt.datetime) and isinstance(until, dt.datetime) and since > until:
        raise FilterError("'since' no puede ser posterior a 'until'")
    return FilterSpec(raw=expression.strip(), **values)  # type: ignore[arg-type]


# ── Apoyo ───────────────────────────────────────────────────────────────────
def _contains_all(haystack: str, needles: tuple[str, ...]) -> bool:
    """¿Aparecen *todas* las subcadenas? (comparación sin distinguir mayúsculas)."""
    lowered = haystack.lower()
    return all(needle.lower() in lowered for needle in needles)


def _tokenize(expression: str) -> list[str]:
    try:
        return shlex.split(expression)
    except ValueError as error:
        raise FilterError(f"expresión mal entrecomillada: {error}") from error


def _severities(value: str, token: str) -> tuple[str, ...]:
    raw = value.strip().lower()
    if raw not in SEVERITIES:
        raise FilterError(f"gravedad desconocida en '{token}' (usa {'/'.join(SEVERITIES)})")
    return severities_at_least(raw)


def _value(field_name: str, value: str, token: str) -> object:
    if field_name in ("since", "until"):
        return _moment(value, field_name, token)
    if field_name == "identifier":
        if not value.isdigit():
            raise FilterError(f"'id' debe ser un número en '{token}'")
        return int(value)
    if field_name == "category":
        lowered = value.lower()
        if lowered not in CATEGORIES:
            raise FilterError(f"área desconocida en '{token}' (usa {'/'.join(CATEGORIES)})")
        return lowered
    if field_name == "severities":
        raise FilterError(f"para la gravedad usa 'severity>={value}'")
    if not value:
        raise FilterError(f"a '{token}' le falta el valor")
    return value


def _moment(value: str, field_name: str, token: str) -> dt.datetime:
    """Interpreta una fecha (``2026-09-01``) o un instante ISO-8601."""
    text = value.strip()
    try:
        if len(text) == 10:
            day = dt.date.fromisoformat(text)
            moment = dt.datetime.combine(day, dt.time.min, tzinfo=dt.timezone.utc)
            # 'hasta una fecha' incluye ese día completo.
            if field_name == "until":
                return moment + dt.timedelta(days=1) - dt.timedelta(microseconds=1)
            return moment
        return parse_instant(text)
    except ValueError as error:
        raise FilterError(f"fecha no interpretable en '{token}'") from error
