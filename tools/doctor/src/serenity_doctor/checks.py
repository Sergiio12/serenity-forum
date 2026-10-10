"""Los frentes de la revisión, uno por función y cada hallazgo con su arreglo.

Cada comprobación intenta ser inocua (no toca nada, solo lee), rápida y
explicativa: el ``remedy`` de cada hallazgo remite a los scripts y a las
versiones del propio repositorio, nunca a internet generico.
"""

from __future__ import annotations

import re
import socket
import subprocess
import urllib.error
import urllib.request
from pathlib import Path

from serenity_doctor.model import Finding, Section

JAVA_MIN = 21
NODE_MIN = 22
NPM_MIN = 10
PYTHON_MIN = (3, 10)

MIGRATION_PATTERN = re.compile(r"^V(\d+)__([a-z0-9_]+)\.sql$")
HTTP_TIMEOUT = 8


class CheckError(RuntimeError):
    """Un frente no se puede ni siquiera evaluar."""


# ── Entorno ─────────────────────────────────────────────────────────────────

def _run_version(command: list[str]) -> str | None:
    """stdout+stderr del comando (algunos imprimen la versión por stderr)."""
    try:
        result = subprocess.run(
            command, capture_output=True, text=True, timeout=HTTP_TIMEOUT, check=False
        )
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return None
    output = (result.stdout + result.stderr).strip()
    return output if result.returncode == 0 else None


def check_environment() -> Section:
    section = Section(title="Entorno (ejecutables y versiones)")
    expectations = [
        ("java", ["java", "-version"], JAVA_MIN, "Java",
         "Instala un JDK 21 y asegúrate de que `java -version` lo muestra primero en el PATH."),
        ("node", ["node", "-v"], NODE_MIN, "Node.js",
         "Instala Node.js 22 (o activa tu gestor de versiones con la versión fijada)."),
        ("npm", ["npm", "-v"], NPM_MIN, "npm",
         "npm viaja con Node.js: al actualizar Node debería alcanzar la 10 sin instalar nada."),
    ]
    for key, command, minimum, label, remedy in expectations:
        output = _run_version(command)
        section.findings.append(_version_finding(key, output, minimum, label, remedy, command[0]))
    import sys

    python_name = "python"
    section.findings.append(
        Finding.ok(python_name, f"Python {sys.version_info.major}.{sys.version_info.minor} en uso")
        if sys.version_info[:2] >= PYTHON_MIN
        else Finding.fail(
            python_name,
            f"Python {sys.version_info.major}.{sys.version_info.minor} es demasiado viejo",
            f"Las herramientas piden Python {PYTHON_MIN[0]}.{PYTHON_MIN[1]} o superior.",
        )
    )
    return section


def _version_finding(key: str, output: str | None, minimum: int, label: str,
                     remedy: str, command: str) -> Finding:
    if output is None:
        return Finding.fail(key, f"`{command}` no existe o no responde", remedy)
    match = re.search(r"(\d+)(?:\.(\d+))?(?:\.(\d+))?", output)
    if not match:
        return Finding.warn(key, f"`{command}` respondió algo ilegible: {output[:40]}", remedy)
    major = int(match.group(1))
    if major >= minimum:
        return Finding.ok(key, f"{label} {major} presente")
    return Finding.fail(key, f"{label} {major} está por debajo del suelo {minimum}", remedy)


# ── Migraciones ───────────────────────────────────────────────────────────

def check_migrations(repo: Path) -> Section:
    section = Section(title="Migraciones Flyway")
    folder = repo / "apps" / "api-java" / "src" / "main" / "resources" / "db" / "migration"
    if not folder.is_dir():
        section.findings.append(
            Finding.fail("carpeta", f"No existe {folder}",
                         "¿Estás en la raíz del repositorio? Pasa --repo con la ruta correcta.")
        )
        return section
    versions: dict[int, str] = {}
    for file in sorted(folder.glob("*.sql")):
        match = MIGRATION_PATTERN.match(file.name)
        if not match:
            section.findings.append(
                Finding.warn("nombre", f"{file.name} no sigue el patrón V{{n}}__nombre.sql",
                             "Flyway lo ignoraría: renómbralo siguiendo la convención.")
            )
            continue
        number = int(match.group(1))
        if number in versions:
            both = f"V{number} aparece dos veces: {versions[number]} y {file.name}"
            section.findings.append(
                Finding.fail("duplicada", both,
                             "Una migración nunca se renombra tras publicarse: "
                             "deshaz la copia y crea V(n+1).")
            )
        else:
            versions[number] = file.name
    if not versions:
        section.findings.append(
            Finding.fail("vacía", "No hay ninguna migración V*__*.sql en la carpeta",
                         "El servidor no arrancaría: restaura las migraciones del repositorio.")
        )
        return section
    highest = max(versions)
    gaps = [n for n in range(1, highest + 1) if n not in versions]
    if gaps:
        section.findings.append(
            Finding.fail("huecos", f"Faltan V{', V'.join(str(n) for n in gaps[:6])}"
                                   + ("…" if len(gaps) > 6 else ""),
                         "La secuencia debe ser cerrada de V1 hasta la última; "
                         "compara con el repositorio limpio.")
        )
        return section
    section.findings.append(
        Finding.ok("secuencia",
                   f"V1…V{highest} cerrada, sin huecos ni duplicados ({len(versions)} ficheros)")
    )
    section.findings.append(_postgres_mirror(folder, set(versions.values())))
    return section


def _postgres_mirror(h2_folder: Path, h2_names: set[str]) -> Finding:
    """Cada migración se escribe dos veces; la copia PostgreSQL es la que corre en producción.

    Solo compara nombres: la forma de las sentencias la juzga `make schema-parity`
    y la prueba de verdad es `make postgres-smoke`. Pero una migración que falta
    en la carpeta PostgreSQL ya cuenta un despliegue que no arrancará.
    """
    pg_folder = h2_folder.with_name("migration-postgres")
    if not pg_folder.is_dir():
        return Finding.fail("dialecto", f"No existe {pg_folder}",
                            "La aplicación corre en producción sobre PostgreSQL con esa "
                            "carpeta; restáurala del repositorio.")
    pg_names = {f.name for f in pg_folder.glob("V*__*.sql")}
    only_h2 = sorted(h2_names - pg_names)
    only_pg = sorted(pg_names - h2_names)
    if only_h2 or only_pg:
        parts = []
        if only_h2:
            parts.append("sin copia PostgreSQL: " + ", ".join(only_h2[:4]))
        if only_pg:
            parts.append("solo en PostgreSQL: " + ", ".join(only_pg[:4]))
        return Finding.fail("dialecto", "; ".join(parts),
                            "Cada migración vive en db/migration y db/migration-postgres con "
                            "el mismo nombre; make schema-parity compara su forma.")
    return Finding.ok("dialecto",
                      f"db/migration-postgres refleja las {len(pg_names)} migraciones")


# ── Configuración ─────────────────────────────────────────────────────────

_EXPECTED_KEYS = [
    ("serenity.jwt.expiration-minutes", "sesión firmada"),
    ("serenity.security.login-attempts", "muro de login"),
    ("serenity.security.username-checks-per-hour", "anti-sondeo de nombres"),
    ("serenity.posting.threads-per-hour", "techo anti-flood de hilos"),
    ("serenity.posting.reports-per-hour", "techo anti-flood de reportes"),
]

_CONFUSED_SECRETS = ("cambia-esto", "changeme", "password", "clave-de-prueba")


def check_config(repo: Path) -> Section:
    section = Section(title="Configuración de la API")
    base = repo / "apps" / "api-java" / "src" / "main" / "resources" / "application.yml"
    if not base.is_file():
        section.findings.append(
            Finding.fail("application.yml", f"No existe {base}",
                         "La API no arranca sin él; restaura el fichero del repositorio.")
        )
        return section
    text = base.read_text(encoding="utf-8")
    for key, why in _EXPECTED_KEYS:
        if re.search(rf"^\s*{re.escape(key.rsplit('.', 1)[-1])}:", text, re.M):
            continue
        section.findings.append(
            Finding.warn(key, f"no aparece en application.yml (alimenta «{why}»)",
                         "Sin él la opción cae a un valor por defecto implícito: "
                         "fíjalo explícitamente.")
        )
    secret_match = re.search(r"^\s*secret:\s*(.+?)\s*$", text, re.M)
    if secret_match:
        secret = secret_match.group(1).strip("\"'")
        if any(marker in secret.lower() for marker in _CONFUSED_SECRETS) or len(secret) < 32:
            section.findings.append(
                Finding.fail("jwt.secret",
                             f"secreto débil o de demostración ({len(secret)} caracteres)",
                             "Genera 48+ caracteres arbitrarios y súbelos por variable de"
                             " entorno o fichero local no versionado.")
            )
        else:
            section.findings.append(
                Finding.ok("jwt.secret", "secreto de sesión de longitud firmada"))
    else:
        section.findings.append(
            Finding.warn("jwt.secret", "no hay secreto fijado en application.yml",
                         "Se supone inyectado fuera del repo (variable de entorno); "
                         "verifica que llegará.")
        )
    if not section.findings:
        section.findings.append(Finding.ok("application.yml", "todas las claves vigentes firmadas"))
    return section


# ── Artefactos construidos ──────────────────────────────────────────────────

def check_build_artifacts(repo: Path) -> Section:
    section = Section(title="Artefactos construidos")
    node_modules = repo / "apps" / "web-angular" / "node_modules"
    if node_modules.is_dir():
        section.findings.append(Finding.ok("node_modules", "dependencias del frontend instaladas"))
    else:
        section.findings.append(
            Finding.warn("node_modules", "el frontend no tiene dependencias instaladas",
                         "cd apps/web-angular && npm ci  (nunca `npm install`: el lockfile manda)")
        )
    dist = repo / "apps" / "web-angular" / "dist" / "web"
    if dist.is_dir():
        section.findings.append(Finding.ok("frontend", "dist/web construido"))
    else:
        section.findings.append(
            Finding.info("frontend",
                         "dist/web no construido aún (solo hace falta para servir estáticos)")
        )
    target_dir = repo / "apps" / "api-java" / "target"
    jars = list(target_dir.glob("*.jar")) if target_dir.is_dir() else []
    if jars:
        section.findings.append(Finding.ok("api", f"JAR construido: {jars[0].name}"))
    else:
        section.findings.append(
            Finding.info("api", "sin JAR construido aún; scripts-agent-ai/api-build.sh lo genera")
        )
    data_dir = repo / "apps" / "api-java" / "data"
    dbs = list(data_dir.glob("*.mv.db")) if data_dir.is_dir() else []
    if dbs:
        biggest = max(dbs, key=lambda f: f.stat().st_size)
        size_mb = biggest.stat().st_size / 1_048_576
        section.findings.append(Finding.ok("h2", f"base en {biggest.name} ({size_mb:.1f} MiB)"))
    else:
        section.findings.append(
            Finding.info("h2", "sin base H2 aún: se crea sola al primer arranque de la API")
        )
    return section


# ── Paquete offline ────────────────────────────────────────────────────────

_DEPENDENCY_BLOCK = re.compile(r"<dependency>(.*?)</dependency>", re.S)
_ARTIFACT_ID = re.compile(r"<artifactId>\s*([^<\s]+)\s*</artifactId>")


def pom_artifacts(pom: Path) -> list[str]:
    """artifactId de cada dependencia directa del pom (solo el bloque <dependencies> raíz)."""
    text = pom.read_text(encoding="utf-8")
    start = text.find("<dependencies>")
    end = text.find("</dependencies>", start)
    if start < 0 or end < 0:
        return []
    found: list[str] = []
    for block in _DEPENDENCY_BLOCK.findall(text[start:end]):
        match = _ARTIFACT_ID.search(block)
        if match and match.group(1) not in found:
            found.append(match.group(1))
    return found


def check_offline_bundle(repo: Path, libs_dir: Path | None = None) -> Section:
    """El paquete de `ci/deps-cache` compila igual aunque le falte una dependencia nueva.

    bootstrap-deps.sh solo miraba que la carpeta existiera, y un paquete anterior
    al driver de PostgreSQL pasó la suite entera (H2) y reventó al arrancar sobre
    el motor de producción. Aquí se compara el pom con los JAR de verdad.
    """
    section = Section(title="Paquete offline (scripts-agent-ai)")
    libs = libs_dir if libs_dir is not None else Path.home() / ".m2" / "serenity" / "libs"
    pom = repo / "apps" / "api-java" / "pom.xml"
    if not pom.is_file():
        section.findings.append(
            Finding.fail("pom", f"No existe {pom}",
                         "¿Estás en la raíz del repositorio? Pasa --repo con la ruta correcta.")
        )
        return section
    if not libs.is_dir():
        section.findings.append(
            Finding.info("bundle",
                         f"sin paquete offline en {libs} (solo hace falta sin Maven Central); "
                         "scripts-agent-ai/bootstrap-deps.sh lo restaura")
        )
        return section
    artifacts = pom_artifacts(pom)
    missing = [a for a in artifacts if not any(libs.glob(f"{a}-[0-9]*.jar"))]
    if missing:
        section.findings.append(
            Finding.fail("bundle",
                         f"el paquete de {libs} no trae {', '.join(missing)} "
                         f"({len(artifacts) - len(missing)}/{len(artifacts)} dependencias del pom)",
                         "El paquete es anterior al pom: regenera la rama ci/deps-cache "
                         "(deps-cache.yml) o copia los JAR de `mvn dependency:copy-dependencies`.")
        )
    else:
        section.findings.append(
            Finding.ok("bundle",
                       f"{len(artifacts)} dependencias directas del pom presentes en {libs}")
        )
    return section


# ── Puertos ─────────────────────────────────────────────────────────────────

def check_ports(ports: list[int]) -> Section:
    section = Section(title="Puertos libres")
    for port in ports:
        probe = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        probe.settimeout(1)
        try:
            probe.bind(("0.0.0.0", port))
            section.findings.append(Finding.ok(f"puerto {port}", "libre"))
        except OSError:
            section.findings.append(
                Finding.warn(f"puerto {port}", "ocupado",
                             "Cierra lo que lo tenga (¿un arranque viejo?) o arranca "
                             "la pieza con otro puerto.")
            )
        finally:
            probe.close()
    return section


# ── En vivo ─────────────────────────────────────────────────────────────────

def check_live(base_url: str) -> Section:
    section = Section(title="Foro en vivo")
    base = base_url.rstrip("/")
    health = _fetch(base + "/api/health")
    if health is None:
        section.findings.append(
            Finding.fail("api", f"{base}/api/health no responde",
                         "Arranca la API con scripts-agent-ai/api-run.sh y repite el diagnóstico.")
        )
        return section
    section.findings.append(Finding.ok("api", f"/api/health responde en {base}"))
    site = _fetch(base + "/api/site")
    if site is not None:
        section.findings.append(
            Finding.ok("sitio", "las cabeceras públicas del foro también responden"))
    else:
        section.findings.append(
            Finding.warn("sitio", "/api/site no responde aunque /health sí",
                         "Mira el log de arranque por si una migración ha dejado la"
                         " app a medio camino.")
        )
    return section


def _fetch(url: str) -> bytes | None:
    try:
        with urllib.request.urlopen(url, timeout=HTTP_TIMEOUT) as response:
            return response.read()
    except (urllib.error.URLError, TimeoutError, OSError):
        return None
