"""La política de dependencias: qué avisos se aceptan, por qué y hasta cuándo.

Un informe de seguridad sin política es un informe que se ignora: si el
comando falla siempre, nadie lo lee; si nunca falla, no sirve de nada. Aquí se
escribe —en un fichero del repositorio, revisable en el diff— qué avisos se
conocen y aceptan, con su motivo, y **hasta qué fecha**. Pasada esa fecha la
comprobación falla aunque no haya nada nuevo: es la forma de que una excepción
no se vuelva eterna.
"""

from __future__ import annotations

import datetime as dt
import json
from dataclasses import dataclass, field
from pathlib import Path

from .model import SEVERITIES, Advisory

__all__ = ["ECOSYSTEMS", "Accepted", "Policy", "PolicyError", "Result"]

#: Ecosistemas que puede nombrar un grupo aceptado.
ECOSYSTEMS = ("npm", "maven")


class PolicyError(ValueError):
    """La política no se puede leer o no tiene sentido."""


@dataclass(frozen=True)
class Accepted:
    """Un aviso aceptado, con el motivo y la fecha de revisión del grupo."""

    reason: str
    review_by: dt.date | None = None

    def expired(self, today: dt.date) -> bool:
        return self.review_by is not None and today > self.review_by


@dataclass
class Policy:
    """Umbral de fallo y avisos aceptados, cargados de un fichero JSON."""

    fail_at: str = "high"
    review_by: dt.date | None = None
    accepted: dict[str, Accepted] = field(default_factory=dict)
    source: str = ""

    @classmethod
    def load(cls, path: str | Path, ecosystem: str | None = None) -> Policy:
        """Carga la política; con ``ecosystem`` solo cuentan los grupos de ese ecosistema.

        Un grupo sin ``ecosystem`` vale para todos (es la forma antigua, de
        cuando solo había npm). Uno con ``"ecosystem": "maven"`` no se mira al
        juzgar el informe de npm —ni al revés—, para que un aviso de Spring no
        salga como «aceptado que ya no aparece» en la puerta de la SPA.
        """
        file = Path(path)
        if not file.is_file():
            raise PolicyError(f"no hay política en {file} (¿ruta equivocada?)")
        try:
            payload = json.loads(file.read_text(encoding="utf-8"))
        except json.JSONDecodeError as error:
            raise PolicyError(f"{file} no es JSON válido: {error}") from error
        if not isinstance(payload, dict):
            raise PolicyError(f"{file} debe contener un objeto JSON")

        fail_at = str(payload.get("fail-at", "high")).strip().lower()
        if fail_at not in SEVERITIES:
            raise PolicyError(f"'fail-at' debe ser una de {'/'.join(SEVERITIES)}, no {fail_at!r}")
        review_by = _date(payload.get("review-by"), "'review-by'")

        accepted: dict[str, Accepted] = {}
        groups = payload.get("accepted", [])
        if not isinstance(groups, list):
            raise PolicyError("'accepted' debe ser una lista de grupos")
        for group in groups:
            if not isinstance(group, dict):
                raise PolicyError("cada grupo de 'accepted' debe ser un objeto")
            scope = str(group.get("ecosystem") or "").strip().lower()
            if scope and scope not in ECOSYSTEMS:
                raise PolicyError(f"'ecosystem' debe ser uno de {'/'.join(ECOSYSTEMS)}, no {scope!r}")
            if ecosystem and scope and scope != ecosystem:
                continue
            reason = str(group.get("reason") or "").strip()
            if not reason:
                raise PolicyError(
                    "cada grupo aceptado necesita un 'reason' (el motivo se escribe, no se supone)"
                )
            group_review = _date(group.get("review-by"), "'review-by' del grupo") or review_by
            entries = group.get("advisories", [])
            if not isinstance(entries, list) or not entries:
                raise PolicyError(f"el grupo «{reason[:40]}…» no tiene 'advisories'")
            for identifier in entries:
                key = str(identifier).strip()
                if not key:
                    raise PolicyError("hay un identificador vacío en 'advisories'")
                accepted[key] = Accepted(reason=reason, review_by=group_review)

        return cls(fail_at=fail_at, review_by=review_by, accepted=accepted, source=str(file))

    def evaluate(self, advisories: list[Advisory], today: dt.date | None = None) -> Result:
        """Clasifica cada aviso: bloqueante, aceptado, caducado o por debajo del umbral."""
        # Las fechas de la política se comparan en UTC: así el veredicto no
        # cambia según la zona horaria de quien lo ejecuta (o del runner).
        moment = today or dt.datetime.now(dt.timezone.utc).date()
        threshold = SEVERITIES.index(self.fail_at)
        result = Result(policy=self, today=moment)
        for advisory in advisories:
            accepted = self.accepted.get(advisory.identifier)
            if accepted is not None:
                if accepted.expired(moment):
                    result.expired.append((advisory, accepted))
                else:
                    result.accepted.append((advisory, accepted))
                continue
            if advisory.rank >= threshold:
                result.blocking.append(advisory)
            else:
                result.below.append(advisory)

        # Una entrada aceptada que ya no aparece (dependencia actualizada o
        # aviso retirado) no bloquea nada, pero se avisa: la política se limpia.
        seen = {advisory.identifier for advisory in advisories}
        result.stale = sorted(identifier for identifier in self.accepted if identifier not in seen)

        # La política caducada bloquea aunque no haya avisos nuevos.
        for identifier, accepted in self.accepted.items():
            if accepted.expired(moment) and identifier not in seen:
                result.stale_expired.append(identifier)
        return result


@dataclass
class Result:
    """Resultado de aplicar la política a un informe."""

    policy: Policy
    today: dt.date
    blocking: list[Advisory] = field(default_factory=list)
    accepted: list[tuple[Advisory, Accepted]] = field(default_factory=list)
    expired: list[tuple[Advisory, Accepted]] = field(default_factory=list)
    below: list[Advisory] = field(default_factory=list)
    stale: list[str] = field(default_factory=list)
    stale_expired: list[str] = field(default_factory=list)

    @property
    def policy_expired(self) -> bool:
        """¿La revisión global de la política ya venció?"""
        return self.policy.review_by is not None and self.today > self.policy.review_by

    @property
    def ok(self) -> bool:
        return not self.blocking and not self.expired and not self.policy_expired and not self.stale_expired

    @property
    def total(self) -> int:
        return len(self.blocking) + len(self.accepted) + len(self.expired) + len(self.below)


def _date(value: object, field_name: str) -> dt.date | None:
    """Una fecha ISO-8601 (YYYY-MM-DD) o nada."""
    if value in (None, ""):
        return None
    try:
        return dt.date.fromisoformat(str(value))
    except ValueError as error:
        raise PolicyError(f"{field_name} debe ser una fecha YYYY-MM-DD, no {value!r}") from error
