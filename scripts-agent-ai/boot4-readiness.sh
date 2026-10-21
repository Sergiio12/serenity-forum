#!/usr/bin/env bash
# Puerta de compatibilidad hacia Spring Boot 4 (B-38, ADR 0029).
#
# Lee las fuentes de la API y cuenta los patrones que la guía oficial de
# migración (Spring Boot 4.0 Migration Guide, Spring Framework 7.0 Release
# Notes, Spring Security 7 migration) señala como rotos o retirados. Dos
# listas:
#
#   BLOQUEANTES  patrones que ya tienen sustituto en Boot 3.5 y no deben volver
#                a entrar (@MockBean, javax.annotation, DSL de seguridad sin
#                lambdas, propiedades renombradas…). Si aparece uno, falla.
#   INVENTARIO   lo que solo puede cambiar con el salto (imports de Jackson 2,
#                paquetes de Boot que se mueven, starters). Se lista y cuenta
#                para que docs/BOOT4-MIGRACION.md no quede desfasado.
#
# Uso: scripts-agent-ai/boot4-readiness.sh            (puerta; make boot4-readiness)
#      scripts-agent-ai/boot4-readiness.sh --inventory (además lista los ficheros)
set -euo pipefail
cd "$(dirname "$0")/.."
# shellcheck source=scripts-agent-ai/lib.sh
source scripts-agent-ai/lib.sh

SRC="apps/api-java/src"
POM="apps/api-java/pom.xml"
RESOURCES="$SRC/main/resources $SRC/test/resources"
VERBOSE=0
[ "${1:-}" = "--inventory" ] && VERBOSE=1

failures=0

# count_files <regex> <ruta…>: ficheros .java/.properties/.yml que contienen el patrón.
count_files() {
  local pattern="$1"; shift
  grep -rlE --include='*.java' --include='*.properties' --include='*.yml' --include='*.yaml' \
    -- "$pattern" "$@" 2>/dev/null | sort || true
}

blocking() {
  local label="$1" pattern="$2"; shift 2
  local hits
  hits="$(count_files "$pattern" "$@")"
  if [ -n "$hits" ]; then
    failures=$((failures + 1))
    printf '  \033[0;31m✖\033[0m %s\n' "$label"
    printf '%s\n' "$hits" | sed 's/^/      /'
  else
    printf '  \033[0;32m✔\033[0m %s\n' "$label"
  fi
}

# structural <etiqueta> <lista de ficheros que incumplen>: como blocking, con la
# lista ya calculada por el llamante.
structural() {
  local label="$1" hits="$2"
  if [ -n "$hits" ]; then
    failures=$((failures + 1))
    printf '  \033[0;31m✖\033[0m %s\n' "$label"
    printf '%s\n' "$hits" | sed 's/^/      /'
  else
    printf '  \033[0;32m✔\033[0m %s\n' "$label"
  fi
}

inventory() {
  local label="$1" pattern="$2"; shift 2
  local hits n
  hits="$(count_files "$pattern" "$@")"
  n=0
  [ -n "$hits" ] && n="$(printf '%s\n' "$hits" | wc -l | tr -d ' ')"
  printf '  · %-62s %4s fichero(s)\n' "$label" "$n"
  if [ "$VERBOSE" = 1 ] && [ -n "$hits" ]; then
    printf '%s\n' "$hits" | sed 's/^/      /'
  fi
}

info "Boot 4 · patrones bloqueantes (ya tienen sustituto en 3.5):"
blocking "Sin @MockBean/@SpyBean (retirados: @MockitoBean/@MockitoSpyBean)" \
  '@(MockBean|SpyBean)\b' "$SRC/test"
blocking "Sin anotaciones javax.annotation / javax.inject (solo jakarta.*)" \
  'javax\.(annotation|inject)\.' "$SRC"
blocking "DSL de seguridad solo con lambdas (sin .and(), authorizeRequests, antMatchers)" \
  '\.and\(\)|authorizeRequests\(|antMatchers\(|mvcMatchers\(' "$SRC/main"
blocking "Sin AntPathRequestMatcher/MvcRequestMatcher (Security 7: PathPatternRequestMatcher)" \
  '(AntPath|Mvc)RequestMatcher' "$SRC"
blocking "Sin beans HttpMessageConverter ni Jackson2ObjectMapperBuilder (deprecados en Boot 4)" \
  'HttpMessageConverters?\b|Jackson2ObjectMapperBuilder|MappingJackson2' "$SRC/main"
blocking "Sin @JsonComponent/@JsonMixin (pasan a @JacksonComponent/@JacksonMixin)" \
  '@Json(Component|Mixin)\b' "$SRC/main"
blocking "Sin APIs retiradas de Framework 7 (fromHttpUrl, APPLICATION_JSON_UTF8, ListenableFuture, suffixPatternMatch)" \
  'fromHttpUrl\(|APPLICATION_JSON_UTF8|ListenableFuture|[sS]uffixPatternMatch|trailingSlashMatch' "$SRC"
blocking "Sin HttpHeaders como MultiValueMap (Framework 7 lo desacopla)" \
  'HttpHeaders[^;]*\.(entrySet|keySet|values|toSingleValueMap|putAll|containsKey)\(' "$SRC"
blocking "Sin spring.jackson.*/spring.dao.* en propiedades (renombradas)" \
  '^\s*spring\.(jackson|dao)\.' $RESOURCES
# Estructural: @SpringBootTest ya no trae MockMvc; cada clase que lo use lo pide.
structural "@SpringBootTest con MockMvc lleva @AutoConfigureMockMvc explícito" \
  "$(for test in $(grep -rlE '@SpringBootTest' --include='*.java' "$SRC/test" | sort); do
       grep -qE '^\s*(import .*\.MockMvc;|(private |protected |public )?(final )?MockMvc [a-zA-Z])' "$test" && ! grep -q '@AutoConfigureMockMvc' "$test" \
         && echo "$test"; done; true)"
blocking "Sin spring-security-test ni @WithMockUser (Boot 4 exige spring-boot-starter-security-test)" \
  'spring-security-test|@WithMockUser|@WithUserDetails|springSecurity\(\)' "$POM" "$SRC/test"
# Estructural: el MockitoTestExecutionListener de Boot desaparece; @Mock/@Captor
# solo funcionan con la extensión de Mockito.
structural "@Mock/@Captor solo con @ExtendWith(MockitoExtension)" \
  "$(for test in $(grep -rlE '@(Mock|Captor)\b' --include='*.java' "$SRC/test" | sort); do
       grep -q 'MockitoExtension' "$test" || echo "$test"; done; true)"

echo
info "Boot 4 · inventario de lo que cambia con el salto:"
inventory "Imports de Jackson 2 (com.fasterxml.jackson → tools.jackson) en main" \
  'import com\.fasterxml\.jackson\.(databind|core)' "$SRC/main"
inventory "Imports de Jackson 2 en test" \
  'import com\.fasterxml\.jackson\.(databind|core)' "$SRC/test"
inventory "Paquetes de Boot que se mueven (test.autoconfigure.web.servlet, autoconfigure.web, web.server)" \
  'org\.springframework\.boot\.(test\.autoconfigure\.web\.servlet|autoconfigure\.web\.ServerProperties|web\.server\.Compression|test\.web\.server)' "$SRC"
inventory "SPI internas de Hibernate (event.spi, action.spi, engine.spi, persister)" \
  'org\.hibernate\.(event|action|engine|persister)\.' "$SRC/main"
inventory "AntPathMatcher de spring-core (sigue existiendo; revisar frente a PathPattern)" \
  'org\.springframework\.util\.AntPathMatcher' "$SRC/main"
starters="$(grep -oE '<artifactId>spring-boot-starter-[a-z-]+</artifactId>' "$POM" | sed 's/<[^>]*>//g' | sort -u | tr '\n' ' ')"
printf '  · %-62s %s\n' "Starters del pom (web→webmvc; flyway necesita starter propio)" "$starters"
if grep -q '<artifactId>flyway-core</artifactId>' "$POM"; then
  printf '  · %-62s %s\n' "flyway-core directo (Boot 4: spring-boot-starter-flyway)" "sí"
fi

echo
if [ "$failures" -gt 0 ]; then
  fail "Boot 4: $failures patrón(es) bloqueante(s). Corrígelos en 3.5 antes de intentar el salto (docs/BOOT4-MIGRACION.md)."
fi
ok "Boot 4: sin patrones bloqueantes; el inventario está en docs/BOOT4-MIGRACION.md."
