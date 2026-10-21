#!/usr/bin/env bash
# Aplica la política de dependencias (.deps-audit.json) al backend: la lista
# resuelta del pom se cruza con la GitHub Advisory Database, la misma base que
# alimenta Dependabot (tools/deps-audit, orden `check-maven`).
#
# De dónde sale la lista, por orden de preferencia:
#   1. `mvn dependency:list` sobre el pom, si hay Maven: es la verdad del pom.
#   2. `dependencies.txt` del paquete offline (rama ci/deps-cache), si el
#      paquete está al día con el pom (misma versión de Spring Boot). Un
#      paquete desfasado no se juzga: diría cosas de versiones que el pom ya
#      no declara. En ese caso la comprobación se omite con aviso y la CI
#      (`Avisos Maven`) es la que la hace de verdad.
#
# La consulta necesita red hacia api.github.com; con GITHUB_TOKEN o GH_TOKEN
# (o `gh auth token`) la cuota es holgada; sin token, la API admite 60
# peticiones por hora, de sobra para un pom de este tamaño.
source "$(dirname "$0")/lib.sh"
set -euo pipefail

POLICY="$REPO_ROOT/.deps-audit.json"
LIST="${SERENITY_MAVEN_DEPS:-/tmp/serenity-maven-deps.txt}"

pom_parent_version() {
  sed -n '/<parent>/,/<\/parent>/p' "$API_DIR/pom.xml" | sed -n 's/.*<version>\([^<]*\)<\/version>.*/\1/p' | head -1
}

if have_maven; then
  info "Resolviendo las dependencias del pom con Maven…"
  (cd "$API_DIR" && mvn -B -q --no-transfer-progress dependency:list -DincludeScope=runtime -DoutputFile="$LIST")
elif [ -f "$LIBS_DIR/dependencies.txt" ]; then
  expected="$(pom_parent_version)"
  if grep -q "org.springframework.boot:spring-boot:jar:${expected}:" "$LIBS_DIR/dependencies.txt"; then
    cp "$LIBS_DIR/dependencies.txt" "$LIST"
    info "Sin Maven: se usa la lista del paquete offline (Spring Boot ${expected})."
  else
    warn "El paquete offline no está al día con el pom (Spring Boot ${expected}): regenera la rama ci/deps-cache (deps-cache.yml). Comprobación de avisos Maven omitida; la hace la CI."
    exit 0
  fi
else
  warn "Sin Maven y sin lista en el paquete offline (anterior a 2026-10): comprobación de avisos Maven omitida; la hace la CI (regenera ci/deps-cache para tenerla en local)."
  exit 0
fi

if [ -z "${GITHUB_TOKEN:-}${GH_TOKEN:-}" ] && command -v gh >/dev/null 2>&1; then
  GH_TOKEN="$(gh auth token 2>/dev/null || true)"
  export GH_TOKEN
fi

cd "$REPO_ROOT"
PYTHONPATH=tools/deps-audit/src "${PYTHON:-python3}" -m serenity_deps_audit check-maven "$LIST" --policy "$POLICY"
