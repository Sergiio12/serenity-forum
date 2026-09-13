"""Volcado de ejemplo, para probar la consola sin el foro en marcha.

Se genera de forma determinista (misma semilla, mismo volcado) para que sirva de
captura reproducible en la documentación y de datos en las pruebas de interfaz.
"""

from __future__ import annotations

import datetime as dt
import json
import random

__all__ = ["sample_events", "sample_ndjson"]

_ACTIONS = (
    ("login_failed", "Intento de acceso con credenciales rechazadas desde <ip>."),
    ("login_failed", "Contraseña incorrecta en el tercer intento."),
    ("register", "Alta completada con la invitación <código>."),
    ("invite_created", "Invitación <código> creada por la administración."),
    ("invite_used", "Registro con la invitación <código>."),
    ("invite_revoked", "Invitación <código> retirada."),
    ("password_changed", "Contraseña actualizada por el propio miembro."),
    ("totp_enabled", "Segundo factor (TOTP) activado."),
    ("totp_disabled", "Segundo factor (TOTP) desactivado."),
    ("config_changed", "Cambio de la configuración del sitio: lema del foro."),
    ("access_mode_changed", "El foro pasa a modo privado con invitación."),
    ("related_accounts_checked", "Consulta de cuentas relacionadas de un miembro."),
)

_MEMBERS = ("admin", "EquipoSerenidad", "nube_tinta", "apuntes_y_cafe", "te_escucho", "")

_BAD_PLACES = ("203.0.113.24", "198.51.100.7", "2001:db8::1")


def sample_events(count: int = 60, seed: int = 20260912) -> list[dict]:
    """Genera ``count`` eventos de ejemplo, en orden cronológico."""
    rng = random.Random(seed)
    start = dt.datetime(2026, 9, 10, 8, 0, tzinfo=dt.timezone.utc)
    events: list[dict] = []
    for index in range(1, count + 1):
        action, detail = rng.choice(_ACTIONS)
        actor = rng.choice(_MEMBERS)
        moment = start + dt.timedelta(minutes=rng.randint(0, 60 * 40))
        detail = (
            detail.replace("<ip>", rng.choice(_BAD_PLACES))
            .replace("<código>", f"{_code(rng)}-{_code(rng)}-{_code(rng)}")
        )
        if action == "login_failed" and rng.random() < 0.3:
            detail += f" Cuenta {rng.choice(_MEMBERS[:4])}@ejemplo.org."
        events.append(
            {
                "id": index,
                "actor": actor,
                "action": action,
                "detail": detail,
                "createdAt": moment.isoformat().replace("+00:00", "Z"),
            }
        )
    events.sort(key=lambda row: row["createdAt"])
    return events


def sample_ndjson(count: int = 60, seed: int = 20260912) -> str:
    """El volcado de ejemplo en NDJSON, listo para ``--source``."""
    return "".join(
        json.dumps(row, ensure_ascii=False) + "\n" for row in sample_events(count=count, seed=seed)
    )


def _code(rng: random.Random) -> str:
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(rng.choice(alphabet) for _ in range(4))
