"""Datos de demostración: una cola de visitante y ruido a su alrededor.

El pulso demo cuenta una historia reconocible: un visitante anónimo golpea
dos veces una ruta administrativa (seguridad), el equipo lo revisa (moderación
+ auditores), la regla automática corta otra descarga (system) y el barrido de
retención deja su recibo. Todo encadenado con la misma marca, más eventos
sueltos de la vida diaria para que los filtros tengan sobre qué morder.

Deterministic con ``--seed``: los tests y las capturas repiten el mismo lote.
"""

from __future__ import annotations

import random
import uuid
from datetime import UTC, datetime, timedelta

from serenity_journal_inspector.model import JournalEvent

_BASE = datetime(2026, 9, 17, 9, 40, 0, tzinfo=UTC)


def demo_events(count: int = 96, seed: int = 42) -> list[JournalEvent]:
    random.seed(seed)
    events: list[JournalEvent] = []
    spread = _spread(count)
    events.extend(_pulse_correlated(spread))
    events.extend(_background_noise(spread, count=count))
    events.sort(key=lambda event: (event.created_at or _BASE, event.action))
    return events


def _spread(count: int) -> list[datetime]:
    """Instantes monótonos repartidos en el día, para ordenar después."""
    return [_BASE + timedelta(minutes=n * 137 / max(count, 1)) for n in range(count)]


def _pulse_correlated(spread: list[datetime]) -> list[JournalEvent]:
    """El pulso protagonista: mismo ``correlation_id``, seis pasos, cuatro canales."""
    mark = str(uuid.uuid5(uuid.NAMESPACE_URL, "serenity/pulse-demo"))
    intruder_ip = "203.0.113.44"
    steps = [
        ("audit", "WARN", "request_unauthenticated", None, intruder_ip,
         "Acceso anónimo a POST /api/admin/users/demo/ban — HTTP 401"),
        ("audit", "WARN", "request_unauthenticated", None, intruder_ip,
         "Acceso anónimo a POST /api/admin/users/demo/ban — HTTP 401 (re)intento"),
        ("security", "WARN", "ip_flagged", None, intruder_ip,
         "Cabecera de proxy sospechosa: misma dirección en X-Forwarded-For y en cadena"),
        ("moderation", "INFO", "related_accounts_checked", "admin", None,
         "El equipo consultó posibles cuentas relacionadas"),
        ("moderation", "WARN", "ban_user", "admin", intruder_ip,
         "Cuarentena de señales: dos rechazos por anónimo y proxy contradictorio"),
        ("system", "INFO", "observability_purged", None, None,
         "Barrido de retención: 1.240 filas del diario y 96 registros fuera de plazo"),
    ]
    events: list[JournalEvent] = []
    for index, (channel, level, action, actor, ip, detail) in enumerate(steps):
        events.append(
            JournalEvent(
                id=9000 + index,
                created_at=spread[index],
                level=level,
                channel=channel,
                action=action,
                actor=actor,
                ip=ip,
                correlation_id=mark,
                detail=detail,
            )
        )
    return events


def _background_noise(spread: list[datetime], count: int) -> list[JournalEvent]:
    """La vida diaria alrededor del pulso, para ejercitar filtros y estadísticas."""
    actions_audit = [
        ("login_ok", "nube_tinta", None, "Entró con 2FA desde su navegador habitual"),
        ("login_failed", None, "83.57.200.19", "Contraseña equivocada"),
        ("invite_created", "admin", None, "Nueva invitación con caducidad de 72 h"),
        ("username_available", None, "91.121.12.7",
         "Disponibilidad de nombres degradada por ventana"),
    ]
    actions_mod = [
        ("resolve_report", "EquipoSerenidad", None, "Informe resuelto con aviso al autor"),
        ("dismiss_report", "EquipoSerenidad", None, "Informe descartado: contenido válido"),
        ("rename_tag", "EquipoSerenidad", None, "Claridad: «desasosiego» pasa a «ansiedad leve»"),
    ]
    actions_sec = [
        ("2fa_verified", "apuntes_y_cafe", None, "Segundo factor válido al entrar"),
        ("session_revoked", "paso_a_paso", None, "Cambio de contraseña: sesiones viejas anuladas"),
    ]
    actions_sys = [
        ("rate_limit_429", None, "77.210.140.3", "Canal agotado: reports/h por cuenta"),
        ("watcher_notifications", None, None, "Lote de vigilantes despachado"),
    ]
    catalogue = (
        [("audit", "WARN", *row) for row in actions_audit]
        + [("moderation", "INFO", *row) for row in actions_mod]
        + [("security", "INFO", *row) for row in actions_sec]
        + [("system", "INFO", *row) for row in actions_sys]
    )
    events: list[JournalEvent] = []
    for index, moment in enumerate(spread[6:], start=1):
        channel, level_unused, action, actor, ip, detail = catalogue[index % len(catalogue)]
        level = level_unused
        if index % 17 == 0:
            level = "ERROR"
            detail = detail + " — el intento terminó en excepción controlada"
        events.append(
            JournalEvent(
                id=7000 + index,
                created_at=moment,
                level=level,
                channel=channel,
                action=action,
                actor=actor,
                ip=ip,
                correlation_id=str(uuid.uuid5(uuid.NAMESPACE_URL, f"serenity/ruido/{index}")),
                detail=detail,
            )
        )
    return events
