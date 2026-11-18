# Atajos de desarrollo del foro Serenity.
#
# Un único punto de entrada para lo que se hace a diario. Cada objetivo llama a
# las mismas herramientas que usa la CI (`scripts-agent-ai/` y `tools/`), así que
# no hay dos formas distintas de comprobar lo mismo.
#
# Este Makefile es para Linux y macOS. En Windows 10 los equivalentes son
# PowerShell y están en `scripts/*.ps1`: `scripts\check.ps1` es el equivalente de
# `make check` y `scripts\help.ps1` el de `make help`. Ver `scripts/README.md`.
#
#   make help          lista este catálogo
#   make check         todo lo verificable sin navegador (API, web, dependencias, herramientas y auditoría)
#   make audit         auditor estático del repositorio (tools/guard)
#   make api-run       arranca la API en el puerto 8080
#   make web-start     arranca la SPA en el puerto 4200 (WEB_HOST=0.0.0.0 dentro
#                      de un contenedor; WEB_ALLOWED_HOSTS si el proxy usa otro nombre)
#
# Requisitos por objetivo:
#   api-*    JDK 21 y el bundle offline de dependencias (scripts-agent-ai/bootstrap-deps.sh)
#   web-*    Node 22 y `npm ci` dentro de apps/web-angular
#   tools-*  Python 3.10+; el auditor necesita Zig (scripts-agent-ai/bootstrap-tools.sh)
#   audit-rs-*  Rust 1.88 y libsqlite3 del sistema (scripts-agent-ai/bootstrap-rust.sh)
#   audit-desktop-*  JDK 21 y el bundle offline (scripts-agent-ai/bootstrap-deps.sh); sin dependencias propias
#   e2e      API y SPA arrancadas, y `npm ci` dentro de scripts/e2e

SHELL := /bin/bash
PYTHON ?= python3
NPM ?= npm
API_DIR := apps/api-java
WEB_DIR := apps/web-angular
PORT ?= 8080
WEB_PORT ?= 4200
# La SPA escucha en localhost, que es lo que quiere quien desarrolla en su
# máquina. Dentro de un contenedor —o detrás de un proxy de vistas previas— tiene
# que escuchar fuera del bucle local: `make web-start WEB_HOST=0.0.0.0`. Si además
# el nombre público del host no está entre los que el servidor de desarrollo
# acepta, se añaden aquí separados por espacios (un punto delante permite el
# dominio y sus subdominios): `WEB_ALLOWED_HOSTS=.ejemplo.app`.
WEB_HOST ?= localhost
WEB_ALLOWED_HOSTS ?=
BUMP ?= patch
AUDIT_RS_RELEASE ?=

.DEFAULT_GOAL := help
.PHONY: help check api-build api-test api-checkstyle api-run web-install web-build web-typecheck \
        web-test web-lint web-start deps-check deps-check-maven api-coverage tools-setup tools-test tools-lint lint-sh api-surface \
        guard-build guard-test audit version-show version-check version-next e2e clean \
        schema-parity schema-check a11y-check ui-audit ui-action-icons ui-states ui-states-phone ui-moderation-regression ui-report-batch-regression ui-queue-pagination-regression ui-feedback-regression ui-forced-colors-regression ui-reflow-regression ui-queue-session-regression ui-sanction-gate-regression ui-staff-notes-regression ui-profile-moderation-regression ui-profile-wall-regression ui-thread-report-regression ui-thread-interactions-regression ui-thread-moderation-regression ui-category-moderation-regression ui-shell-search-regression ui-ime-regression ui-ime-pointer-regression ui-ime-replay-regression ui-dossiers-regression ui-overview-regression ui-safety-regression ui-log-regression ui-stepup-regression ui-guest-reflow ui-outages ui-csp ui-snapshots-write ui-snapshots-check deploy-env-check nginx-check gates-check postgres-smoke postgres-migrate boot4-readiness \
        audit-rs-setup audit-rs-build audit-rs-test audit-rs-lint \
        audit-rs-serve audit-rs-demo audit-rs-dashboard \
        audit-desktop-build audit-desktop-test audit-desktop-lint audit-desktop-run audit-desktop-package

# ── Ayuda ────────────────────────────────────────────────────────────────────
help: ## Muestra este catálogo de objetivos
	@echo "Objetivos disponibles:"
	@grep -hE '^[a-zA-Z0-9_-]+:.*?## ' $(MAKEFILE_LIST) \
	  | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-16s\033[0m %s\n", $$1, $$2}'
	@echo
	@echo "Variables: PORT=$(PORT) (api-run, web-start, audit-rs-serve) · TOKEN= (audit-rs-serve, obligatoria) · BUMP=$(BUMP) (version-next)"

# ── Todo ─────────────────────────────────────────────────────────────────────
check: version-check api-checkstyle api-test postgres-migrate postgres-smoke web-typecheck web-test web-lint web-build deps-check tools-test tools-lint \
       lint-sh guard-test api-surface schema-check schema-parity a11y-check ui-action-icons i18n-check deploy-env-check nginx-check boot4-readiness gates-check audit \
       audit-rs-lint audit-rs-test audit-desktop-lint audit-desktop-test ## Verifica API, web, dependencias, herramientas, auditoría y módulo técnico
	@echo "Comprobación completa en verde."

# La misma verificación que la CI, con el navegador incluido (necesita una API y
# una SPA ya arrancadas: `make api-run` y `make web-start` en dos terminales).
check-all: check e2e ## Verificación completa, con la suite E2E incluida
	@echo "Verificación completa (incluido navegador) en verde."

# ── API (Java) ───────────────────────────────────────────────────────────────
api-build: ## Compila la API (apps/api-java/target/classes)
	bash scripts-agent-ai/api-build.sh

api-test: ## Ejecuta la suite de integración de la API
	bash scripts-agent-ai/api-test.sh

api-coverage: ## Suite de la API con JaCoCo: informe en target/site/jacoco y suelo del pom (ADR 0023)
	PYTHON=$(PYTHON) bash scripts-agent-ai/api-coverage.sh

# La suite corre sobre H2; esto arranca la aplicación entera contra PostgreSQL 16
# (migraciones del dialecto, validación de entidades y un recorrido de escritura,
# búsqueda, exportación y consola). Sin servidor usa el PostgreSQL empaquetado que
# instala bootstrap-tools.sh; con SERENITY_DB_URL usa el que se le indique.
postgres-smoke: ## Arranca la API contra PostgreSQL 16 (efímero o SERENITY_DB_URL) y recorre sus rutas clave
	scripts-agent-ai/postgres-smoke.sh

postgres-migrate: ## Aplica las migraciones del dialecto en un PostgreSQL 16 real (sin JVM) y coteja su catálogo
	scripts-agent-ai/postgres-migrate.sh

api-checkstyle: ## Comprueba el estilo del código Java
	bash scripts-agent-ai/api-checkstyle.sh

api-run: ## Arranca la API en el puerto PORT (por defecto 8080)
	bash scripts-agent-ai/api-run.sh $(PORT)

# ── Web (Angular) ────────────────────────────────────────────────────────────
web-install: ## Instala las dependencias de la SPA desde el lockfile
	cd $(WEB_DIR) && $(NPM) ci

# El build de producción es puerta: compila las plantillas con AOT y tipos
# estrictos (ni Jest ni web-typecheck las miran) y un aviso lo rompe, igual que
# en la CI. Un mismo script para los dos sitios.
web-build: ## Build de producción de la SPA (falla con avisos; AOT comprueba las plantillas)
	scripts-agent-ai/web-build.sh

# Jest transpila sin comprobar tipos entre ficheros, así que un cambio de modelo
# puede dejar los tests en verde y el build de producción roto. Tres segundos.
web-typecheck: ## Comprueba los tipos de la SPA (tsc, sin emitir)
	cd $(WEB_DIR) && npx tsc -p tsconfig.app.json --noEmit
	@echo "Tipos de la SPA correctos."

web-test: ## Ejecuta los tests de la SPA (Jest)
	cd $(WEB_DIR) && $(NPM) test -- --watch=false

web-lint: ## Pasa ESLint a la SPA
	cd $(WEB_DIR) && $(NPM) run lint

web-start: ## Arranca la SPA en el puerto $(WEB_PORT) (proxificando /api a la API)
	cd $(WEB_DIR) && $(NPM) start -- --port $(WEB_PORT) --host $(WEB_HOST) \
		$(if $(WEB_ALLOWED_HOSTS),--allowed-hosts $(WEB_ALLOWED_HOSTS),)

# ── Auditoría técnica (módulo externo, Rust) ─────────────────────────────────
# No forma parte de la aplicación y por eso no vive en apps/: otro proceso, otra
# base de datos, otra autenticación, otro lenguaje. Sin toolchain de Rust estos objetivos se saltan con un aviso;
# con AUDIT_RS_STRICT=1 fallan, que es lo que hace la CI.
audit-rs-setup: ## Instala el toolchain de Rust fijado por el proyecto
	bash scripts-agent-ai/bootstrap-rust.sh

audit-rs-build: ## Compila el módulo de auditoría técnica (AUDIT_RS_RELEASE=1 para release)
	bash scripts-agent-ai/audit-rs-build.sh $(if $(AUDIT_RS_RELEASE),--release)

audit-rs-test: ## Ejecuta la suite del módulo de auditoría técnica
	bash scripts-agent-ai/audit-rs-test.sh

audit-rs-lint: ## Pasa Clippy (-D warnings) y rustfmt al módulo de auditoría técnica
	bash scripts-agent-ai/audit-rs-lint.sh

audit-rs-serve: ## Arranca el servicio de auditoría técnica (TOKEN=… obligatorio; PORT=8790)
	bash scripts-agent-ai/audit-rs-serve.sh $(if $(PORT),--port $(PORT)) $(if $(TOKEN),--token $(TOKEN))

audit-rs-demo: ## Dibuja el cuadro de mando de ejemplo (ANSI=1 para verlo con color)
	bash scripts-agent-ai/audit-rs-demo.sh $(if $(ANSI),--ansi)

audit-rs-dashboard: ## Abre el cuadro de mando en vivo contra un servicio en marcha
	bash scripts-agent-ai/audit-rs-dashboard.sh $(if $(ANSI),--ansi)

# ── Aplicación de escritorio de la auditoría (Java 21 + Swing) ──────────────
audit-desktop-build: ## Compila la aplicación de escritorio de la auditoría técnica
	bash scripts-agent-ai/audit-desktop-build.sh

audit-desktop-test: ## Pruebas de la aplicación de escritorio (headless; capturas en desktop/target/screenshots)
	bash scripts-agent-ai/audit-desktop-test.sh

audit-desktop-lint: ## Checkstyle sobre la aplicación de escritorio (mismas reglas que la API)
	bash scripts-agent-ai/audit-desktop-lint.sh

audit-desktop-run: ## Abre la aplicación de escritorio (URL=http://…:8790 OPERATOR=operador)
	bash scripts-agent-ai/audit-desktop-run.sh $(if $(URL),--url $(URL)) $(if $(OPERATOR),--user $(OPERATOR))

audit-desktop-package: ## Paquete portátil: JAR + runtime jlink + lanzadores (necesita un JDK 21 completo); el .exe lo hace scripts/audit-desktop-installer.ps1 en Windows
	bash scripts-agent-ai/audit-desktop-package.sh

# ── Dependencias ─────────────────────────────────────────────────────────────
deps-check: deps-check-maven ## Aplica la política de dependencias (.deps-audit.json) a npm audit y a Maven
	cd $(WEB_DIR) && $(NPM) audit --json > /tmp/serenity-npm-audit.json || true
	PYTHONPATH=tools/deps-audit/src $(PYTHON) -m serenity_deps_audit check \
	  /tmp/serenity-npm-audit.json --policy .deps-audit.json

deps-check-maven: ## Cruza las dependencias Maven del pom con la GitHub Advisory Database (política .deps-audit.json)
	PYTHON=$(PYTHON) scripts-agent-ai/deps-check-maven.sh

# ── Herramientas propias (tools/) ────────────────────────────────────────────
tools-setup: ## Prepara el entorno de las herramientas (Zig, Ruff y ShellCheck)
	bash scripts-agent-ai/bootstrap-tools.sh

tools-test: ## Ejecuta las pruebas de los paquetes de Python de tools/
	$(PYTHON) -m unittest discover -s tools/versioning -t tools/versioning
	$(PYTHON) -m unittest discover -s tools/audit-viewer -t tools/audit-viewer
	$(PYTHON) -m unittest discover -s tools/deps-audit -t tools/deps-audit
	$(PYTHON) -m unittest discover -s tools/doctor -t tools/doctor
	$(PYTHON) -m unittest discover -s tools/schema-map -t tools/schema-map
	$(PYTHON) -m unittest discover -s tools/a11y-audit -t tools/a11y-audit
	$(PYTHON) -m unittest discover -s .github/scripts/tests -t .github/scripts
	$(PYTHON) -m unittest discover -s tools/api-surface-map -t tools/api-surface-map
	$(PYTHON) -m unittest discover -s tools/i18n-map -t tools/i18n-map

api-surface: ## Cruza frontend ↔ backend ↔ docs/API.md (rotas, rutas sin documentar o fantasmas = fallo)
	PYTHONPATH=tools/api-surface-map/src $(PYTHON) -m serenity_api_surface_map --root .
	@echo "Superficie API cruzada: ninguna llamada rota y el manual coincide con el código."

# Estas comprobaciones ya existían y ya se documentaban en el README, pero solo
# se podían invocar a mano: sin objetivo no entraban en `make check` ni en la CI,
# y una comprobación que depende de que alguien se acuerde no comprueba nada.
# Reproducen el esquema, comparan sus dos dialectos y revisan el contraste sobre
# el código real, así que un cambio que los rompa se ve aquí y no en producción.
schema-check: ## Reproduce las migraciones Flyway y comprueba el esquema resultante
	PYTHONPATH=tools/schema-map/src $(PYTHON) -m serenity_schema_map check
	@echo "Esquema sin anomalías estructurales."

schema-parity: ## Compara la forma de los esquemas H2 y PostgreSQL
	PYTHONPATH=tools/schema-map/src $(PYTHON) -m serenity_schema_map \
	  --migrations $(API_DIR)/src/main/resources/db/migration-postgres compare \
	  --against $(API_DIR)/src/main/resources/db/migration
	@echo "Paridad estructural H2/PostgreSQL correcta."

a11y-check: ## Comprueba el contraste WCAG AA de los tokens del tema y que todo campo de la SPA tenga nombre accesible
	PYTHONPATH=tools/a11y-audit/src $(PYTHON) -m serenity_a11y_audit check
	PYTHONPATH=tools/a11y-audit/src $(PYTHON) -m serenity_a11y_audit fields

ui-action-icons: ## Revisa iconos en botones y enlaces-botón de todas las plantillas Angular; requiere npm ci en apps/web-angular
	node tools/ui-audit/action-icons.mjs

ui-audit: ## Mide la SPA real en Chromium sin cabeza (botones hermanos desiguales, objetivos < 24 px, desbordes); requiere API y SPA levantadas y `npm install` en tools/ui-audit
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node audit.mjs

ui-snapshots-write: ## Guarda las capturas de referencia de cada pantalla (escritorio y móvil, reloj y animaciones congelados) en tools/ui-audit/snapshots
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node snapshots.mjs write ./snapshots

ui-snapshots-check: ## Compara cada pantalla con su referencia píxel a píxel y deja un *.diff.png por cada cambio; falla si alguna cambió
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node snapshots.mjs check ./snapshots

ui-states: ## Mide el contraste real de cada control en reposo, hover y foco (texto, iconos, borde de campo e indicador de foco) en light y dark; TSV por stdout, resumen por stderr. Filtro opcional: `make ui-states ROUTE=/admin`
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node states.mjs $(ROUTE)

ui-moderation-regression: ## Ensaya colas y confirmaciones de moderación en Chromium sin escrituras reales; requiere API y SPA levantadas
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node moderation-regression.mjs

ui-report-batch-regression: ## Ensaya selección, lotes y foco de denuncias en Chromium sin escrituras reales
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node report-batch-regression.mjs

ui-queue-pagination-regression: ## Ensaya páginas, recuperación, reintentos y foco de las colas sin escrituras reales
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node queue-pagination-regression.mjs

ui-feedback-regression: ## Ensaya avisos, teclado, contraste y diálogos con la SPA de desarrollo
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node feedback-regression.mjs

ui-forced-colors-regression: ## Comprueba foco y estados seleccionados en colores forzados simulados por Chromium
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node forced-colors-regression.mjs

ui-reflow-regression: ## Comprueba portada y perfil cargados con texto ampliado y sin escrituras reales
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node reflow-regression.mjs

ui-queue-session-regression: ## Ensaya cambios de sesión, permisos y POST pendientes en Chromium sin escrituras reales
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node queue-session-regression.mjs

ui-sanction-gate-regression: ## Ensaya la puerta, el reloj y las apelaciones sin escrituras reales
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node sanction-gate-regression.mjs

ui-staff-notes-regression: ## Ensaya notas privadas, permisos, borradores, confirmación y foco sin escrituras reales
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node staff-notes-regression.mjs

ui-profile-moderation-regression: ## Ensaya moderación del perfil, sesiones, reintentos y foco sin escrituras reales
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node profile-moderation-regression.mjs

ui-profile-wall-regression: ## Ensaya permisos, borradores, acciones y foco del muro sin escrituras reales
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node profile-wall-regression.mjs

ui-thread-report-regression: ## Ensaya denuncias, sesiones, acciones públicas y foco del hilo sin escrituras reales
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node thread-report-regression.mjs

ui-thread-interactions-regression: ## Ensaya citas, reacciones, borradores y sesiones del hilo sin escrituras reales
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node thread-interactions-regression.mjs

ui-thread-moderation-regression: ## Ensaya moderación del hilo, permisos, lotes y foco sin escrituras reales
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node thread-moderation-regression.mjs

ui-category-moderation-regression: ## Ensaya categorías, lectura pública y moderación por lotes sin escrituras reales
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node category-moderation-regression.mjs

ui-shell-search-regression: ## Ensaya búsqueda, teclado, capas y reflujo sin escrituras reales
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} node shell-search-regression.mjs

ui-ime-regression: ## Simula composición, envíos y foco en Chromium sin escrituras reales; requiere API y SPA levantadas
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node ime-regression.mjs

ui-ime-pointer-regression: ## Ensaya rueda, tacto, resize y avisos apilados durante composición sin escrituras reales
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node ime-pointer-regression.mjs

ui-ime-replay-regression: ## Ensaya validación nativa y cancelación de una confirmación IME tardía sin escrituras
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} node ime-replay-regression.mjs

ui-dossiers-regression: ## Ensaya el inspector, las fichas y sus permisos en Chromium sin escrituras reales; requiere API y SPA levantadas
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node dossiers-regression.mjs

ui-overview-regression: ## Ensaya resumen, actividad, permisos y navegación en Chromium sin escrituras reales; requiere API y SPA levantadas
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node overview-regression.mjs

ui-safety-regression: ## Ensaya permisos, revisiones y reintentos de señales en Chromium sin escrituras reales; requiere API y SPA levantadas
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node safety-regression.mjs

ui-log-regression: ## Ensaya registro y tarjetas móviles compartidas en Chromium sin escrituras reales; requiere API y SPA levantadas
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node log-regression.mjs

ui-stepup-regression: ## Ensaya confirmación de identidad, cancelación y sesión en Chromium sin escrituras reales; requiere API y SPA levantadas
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node stepup-regression.mjs

ui-guest-reflow: ## Ensaya cabecera pública y cumpleaños con letra ampliada en español e inglés, sin escrituras reales; requiere API y SPA levantadas
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} node guest-reflow.mjs

ui-outages: ## Abre cada ruta desde la portada con la API respondiendo 503 y comprueba que la página lo dice y ofrece «Reintentar» (nunca «no encontrado» ni silencio). Filtro opcional: ROUTE=/t/4
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} node outages.mjs $(ROUTE)

ui-csp: ## Sirve el build de producción con la CSP real de deploy/nginx (Trusted Types incluido) y recorre las 45 rutas como invitado y con sesión: ninguna violación, el worker registrado y el texto enriquecido pintado. Requiere web-build y la API. Filtro opcional: ROUTE=/t/4
	cd tools/ui-audit && SERENITY_API=$${SERENITY_API:-http://localhost:8080} node csp.mjs $(ROUTE)

ui-passkeys: ## Llaves de acceso de extremo a extremo con el autenticador virtual de Chromium (alta en Ajustes, entrada con la llave, retirada con contraseña). Requiere la SPA (:4200) y la API (:8080). SERENITY_USER=paso_a_paso por defecto
	cd tools/ui-audit && node passkeys.mjs

ui-states-phone: ## Lo mismo en un teléfono pequeño exigente: 390×667 con la letra del navegador a 20 px (menús, fichas y diálogos deben caber o desplazarse). Filtro opcional: ROUTE=/t/4
	cd tools/ui-audit && SERENITY_BASE=$${SERENITY_BASE:-http://localhost:4200} SERENITY_API=$${SERENITY_API:-http://localhost:8080} SERENITY_STATES_WIDTHS=390 SERENITY_STATES_HEIGHT=667 SERENITY_STATES_FONT=20 SERENITY_STATES_REFLOW=0 node states.mjs $(ROUTE)

i18n-check: ## Cruza las claves `| t` de la SPA y los textos Java del servidor con sus diccionarios (sin traducir, huérfanas, a medias o concatenadas = fallo)
	PYTHONPATH=tools/i18n-map/src $(PYTHON) -m serenity_i18n_map check
	PYTHONPATH=tools/i18n-map/src $(PYTHON) -m serenity_i18n_map server-check

i18n-report: ## Cobertura de traducción por plantilla y textos del servidor por fichero
	PYTHONPATH=tools/i18n-map/src $(PYTHON) -m serenity_i18n_map report
	PYTHONPATH=tools/i18n-map/src $(PYTHON) -m serenity_i18n_map server-report

deploy-env-check: ## Comprueba que cada variable de deploy/.env.example llega al contenedor vía compose
	scripts-agent-ai/deploy-env-check.sh

boot4-readiness: ## Puerta de compatibilidad hacia Spring Boot 4 (B-38, ADR 0029): patrones retirados e inventario
	scripts-agent-ai/boot4-readiness.sh

# Sin nginx instalado la plantilla se comprueba leyendo y el objetivo avisa;
# con TOOLS_STRICT=1 (la CI) exige el `nginx -t`. `--smoke PUERTO` la arranca
# delante de la API y la SPA locales: `make nginx-check NGINX_SMOKE_PORT=18081`.
nginx-check: ## Ensaya deploy/nginx: render como la imagen, paridad con el README y nginx -t (NGINX_SMOKE_PORT=n: humo)
	scripts-agent-ai/nginx-check.sh $(if $(NGINX_SMOKE_PORT),--smoke $(NGINX_SMOKE_PORT),)

gates-check: ## Comprueba que las puertas (Makefile, CI, tools-test) están cableadas sin huecos
	$(PYTHON) .github/scripts/puertas.py

# Sin Ruff o ShellCheck instalados estos dos objetivos avisan y pasan; con
# TOOLS_STRICT=1 (la CI) la ausencia es un fallo, no un verde vacío.
tools-lint: ## Pasa Ruff a tools/ y .github/scripts (TOOLS_STRICT=1 exige que esté instalado)
	bash -c 'source scripts-agent-ai/lib.sh && ruff_check'

lint-sh: ## Pasa ShellCheck a los scripts de shell (TOOLS_STRICT=1 exige que esté instalado)
	bash -c 'source scripts-agent-ai/lib.sh && shellcheck_check'

# ── Auditoría estática ───────────────────────────────────────────────────────
guard-build: ## Compila el auditor (tools/guard)
	cd tools/guard && bash -c 'source ../../scripts-agent-ai/lib.sh && zig build'

guard-test: ## Ejecuta las pruebas del auditor (unitarias y de oro)
	cd tools/guard && bash -c 'source ../../scripts-agent-ai/lib.sh && zig build test'
	bash tools/guard/tests/golden.sh

# `--strict`: los avisos también hacen fallar. Los techos de .guard son techos,
# no sugerencias; sin esta opción el objetivo decía «sin hallazgos» con cuatro
# ficheros por encima del tamaño máximo.
audit: ## Audita el repositorio con la política de .guard (los avisos también bloquean)
	cd tools/guard && bash -c 'source ../../scripts-agent-ai/lib.sh && zig build'
	tools/guard/zig-out/bin/guard --root . --strict

# ── Versionado ───────────────────────────────────────────────────────────────
version-show: ## Muestra la versión actual y dónde vive
	PYTHONPATH=tools/versioning/src $(PYTHON) -m serenity_version show

version-check: ## Verifica que la versión coincide en los cinco sitios
	PYTHONPATH=tools/versioning/src $(PYTHON) -m serenity_version check

version-next: ## Calcula la versión siguiente (BUMP=major|minor|patch)
	PYTHONPATH=tools/versioning/src $(PYTHON) -m serenity_version next $(BUMP)

# ── Navegador ────────────────────────────────────────────────────────────────
e2e: ## Ejecuta la suite E2E contra una API y una SPA ya arrancadas
	cd scripts/e2e && node suite.js

# ── Limpieza ─────────────────────────────────────────────────────────────────
clean: ## Borra artefactos de build (no toca node_modules ni el bundle de dependencias)
	rm -rf $(API_DIR)/target $(WEB_DIR)/dist $(WEB_DIR)/coverage technical-audit-rs/target technical-audit-rs/desktop/target
	rm -rf tools/guard/zig-out tools/guard/.zig-cache
	find . -name '__pycache__' -type d -prune -exec rm -rf {} +
	@echo "Árbol limpio."
