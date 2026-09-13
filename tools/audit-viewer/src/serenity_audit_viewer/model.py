"""El evento de auditoría y su clasificación.

El contrato del evento es el del *dump* NDJSON que sirve la API
(``GET /api/admin/audit/export``): ``id``, ``actor``, ``action``, ``detail`` y
``createdAt``. Todo lo demás —gravedad, área, etiqueta legible— se deduce aquí,
en un solo sitio, para que la interfaz y los informes no repitan criterios.
"""

from __future__ import annotations

import datetime as dt
from collections.abc import Iterable
from dataclasses import dataclass, field
from typing import Any

__all__ = [
    "CATEGORIES",
    "AuditEvent",
    "Severity",
    "category_of",
    "describe",
    "severity_of",
]

#: Campos del contrato NDJSON, en el orden en que se muestran.
FIELDS = ("id", "actor", "action", "detail", "createdAt")

#: Gravedades, de menos a más grave. El orden importa: la interfaz filtra por umbral.
SEVERITIES = ("info", "notice", "warning", "critical")

#: Áreas funcionales del foro a las que pertenece cada acción.
CATEGORIES = ("auth", "access", "moderation", "admin", "content", "otras")

# Reglas de clasificación: (gravedad, palabras que la disparan). Se aplican en
# orden, así que lo grave va primero. El catálogo de códigos de la API manda,
# pero la gravedad es una decisión de lectura, no de negocio: vive aquí y está
# documentada para poder discutirla.
_SEVERITY_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("critical", ("lockout", "banned", "ban_", "deleted", "breach", "purge")),
    (
        "warning",
        ("failed", "denied", "rejected", "forbidden", "revoked", "blocked", "sanction",
         "rate_", "risk", "mismatch", "invalid"),
    ),
    ("notice", ("changed", "enabled", "disabled", "used", "export", "reset", "checked",
                "created", "resolved", "granted")),
)

_CATEGORY_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("auth", ("login", "logout", "register", "password", "totp", "session", "token", "2fa")),
    ("access", ("invite", "access_mode", "private", "permission", "role")),
    ("moderation", ("sanction", "warn", "ban", "report", "mute", "note", "moderation",
                    "isolate", "denuncia")),
    ("admin", ("config", "site", "setting", "admin", "backup")),
    ("content", ("thread", "post", "edit", "delete", "tag", "poll", "profile", "wall")),
)

#: Etiquetas legibles de los códigos conocidos; lo desconocido se muestra tal cual.
_LABELS: dict[str, str] = {
    "register": "Alta de miembro",
    "login_failed": "Acceso rechazado",
    "login_ok": "Acceso correcto",
    "logout": "Cierre de sesión",
    "password_changed": "Contraseña cambiada",
    "totp_enabled": "Segundo factor activado",
    "totp_disabled": "Segundo factor desactivado",
    "invite_created": "Invitación creada",
    "invite_revoked": "Invitación retirada",
    "invite_used": "Invitación usada",
    "access_mode_changed": "Modo de acceso cambiado",
    "config_changed": "Configuración cambiada",
    "related_accounts_checked": "Cuentas relacionadas consultadas",
}

Severity = str  # uno de SEVERITIES


@dataclass(frozen=True)
class AuditEvent:
    """Un evento del registro de seguridad, ya normalizado."""

    id: int
    actor: str
    action: str
    detail: str
    created_at: dt.datetime

    # Campos que no vienen del dump: se rellenan al cargar y sirven a la interfaz.
    source: str = field(default="", compare=False)

    # ── Construcción ────────────────────────────────────────────────────────
    @classmethod
    def from_row(cls, row: dict[str, Any], source: str = "") -> AuditEvent:
        """Interpreta una fila del dump; lanza ``ValueError`` si no encaja."""
        missing = [name for name in FIELDS if name not in row]
        if missing:
            raise ValueError(f"al evento le faltan campos: {', '.join(missing)}")
        return cls(
            id=int(row["id"]),
            actor=str(row["actor"] or ""),
            action=str(row["action"] or ""),
            detail=str(row["detail"] or ""),
            created_at=parse_instant(str(row["createdAt"])),
            source=source,
        )

    # ── Presentación ────────────────────────────────────────────────────────
    @property
    def severity(self) -> Severity:
        """Gravedad deducida del código de acción."""
        return severity_of(self.action)

    @property
    def category(self) -> str:
        """Área funcional del foro a la que pertenece el evento."""
        return category_of(self.action)

    @property
    def label(self) -> str:
        """Nombre legible de la acción (o el código, si no está en el catálogo)."""
        return describe(self.action)

    @property
    def local_time(self) -> dt.datetime:
        """Fecha del evento en la zona horaria de quien mira."""
        return self.created_at.astimezone()

    def as_row(self, redact: bool = False) -> dict[str, str]:
        """Representación plana para tablas, CSV y exportaciones."""
        from .redact import redact_text  # import local: redact no depende del modelo

        detail = redact_text(self.detail) if redact else self.detail
        return {
            "id": str(self.id),
            "createdAt": self.local_time.strftime("%Y-%m-%d %H:%M:%S"),
            "severity": self.severity,
            "category": self.category,
            "actor": self.actor,
            "action": self.action,
            "label": self.label,
            "detail": detail,
        }

    def to_dict(self, redact: bool = False) -> dict[str, str]:
        """El evento tal y como se exporta a NDJSON/JSON."""
        from .redact import redact_text

        return {
            "id": self.id,
            "actor": self.actor,
            "action": self.action,
            "detail": redact_text(self.detail) if redact else self.detail,
            "createdAt": self.created_at.isoformat(),
            "severity": self.severity,
            "category": self.category,
        }


def parse_instant(raw: str) -> dt.datetime:
    """Interpreta una marca ISO-8601 y la deja en UTC.

    Acepta el ``Z`` del dump de la API y los desfases explícitos
    (``+02:00``), y también fechas sin zona (se asumen UTC, como el servidor).
    """
    text = raw.strip()
    if text.endswith(("Z", "z")):
        text = text[:-1] + "+00:00"
    try:
        moment = dt.datetime.fromisoformat(text)
    except ValueError as error:
        raise ValueError(f"fecha no interpretable: {raw!r}") from error
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=dt.timezone.utc)
    return moment.astimezone(dt.timezone.utc)


def severity_of(action: str) -> Severity:
    """Gravedad de un código de acción."""
    lowered = action.lower()
    for severity, needles in _SEVERITY_RULES:
        if any(needle in lowered for needle in needles):
            return severity
    return "info"


def category_of(action: str) -> str:
    """Área funcional de un código de acción."""
    lowered = action.lower()
    for category, needles in _CATEGORY_RULES:
        if any(needle in lowered for needle in needles):
            return category
    return "otras"


def describe(action: str) -> str:
    """Nombre legible de un código de acción."""
    return _LABELS.get(action.lower(), action)


def severities_at_least(minimum: Severity) -> tuple[Severity, ...]:
    """Las gravedades que cumplen un umbral mínimo."""
    try:
        index = SEVERITIES.index(minimum)
    except ValueError as error:
        raise ValueError(f"gravedad desconocida: {minimum!r}") from error
    return SEVERITIES[index:]


def actions_of(events: Iterable[AuditEvent]) -> list[str]:
    """Códigos distintos presentes en una colección de eventos, ordenados."""
    return sorted({event.action for event in events})
