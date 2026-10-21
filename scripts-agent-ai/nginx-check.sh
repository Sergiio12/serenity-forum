#!/usr/bin/env bash
# Ensayo de la configuración de nginx del despliegue (deploy/nginx/*) sin
# Docker: renderiza la plantilla como lo hace la imagen oficial (envsubst solo
# de ${SERENITY_API_UPSTREAM}), comprueba lo que se puede comprobar leyendo
# —fragmentos incluidos que existen, variables sin sustituir, paridad entre el
# límite estrecho de la plantilla y la tabla de deploy/README.md— y, si hay un
# binario de nginx a mano (en el PATH, en $NGINX_BIN o en ~/tools/nginx), la
# pasa por `nginx -t` dentro de un prefijo temporal que imita el de la imagen.
#
# Con `--smoke PUERTO` arranca además ese nginx unos segundos delante de la
# API local (SERENITY_API_UPSTREAM, por defecto 127.0.0.1:8080) y de la SPA
# compilada (apps/web-angular/dist/web/browser) y comprueba lo que la auditoría
# prometió: cabeceras de endurecimiento, 429 del límite estrecho, registro de
# acceso sin cadena de consulta ni Referer y reenvío de rutas a la SPA.
#
# Sin nginx disponible avisa y pasa; con TOOLS_STRICT=1 la ausencia es un fallo.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=lib.sh
source "$REPO_ROOT/scripts-agent-ai/lib.sh"

NGINX_DIR="$REPO_ROOT/deploy/nginx"
TEMPLATE="$NGINX_DIR/default.conf.template"
README="$REPO_ROOT/deploy/README.md"
SMOKE_PORT=""
if [ "${1:-}" = "--smoke" ]; then
  SMOKE_PORT="${2:?--smoke necesita un puerto}"
fi

WORK="$(mktemp -d)"
NGINX_PID=""
cleanup() {
  if [ -n "$NGINX_PID" ] && kill -0 "$NGINX_PID" 2>/dev/null; then
    kill "$NGINX_PID" 2>/dev/null || true
    wait "$NGINX_PID" 2>/dev/null || true
  fi
  rm -rf "$WORK"
}
trap cleanup EXIT

# ── 1. Render como la imagen oficial ─────────────────────────────────────────
# docker-entrypoint sustituye únicamente las variables definidas en el entorno
# del contenedor; aquí solo existe la que la imagen declara (ENV en web.Dockerfile).
export SERENITY_API_UPSTREAM="${SERENITY_API_UPSTREAM:-api:8080}"
mkdir -p "$WORK/conf.d" "$WORK/snippets" "$WORK/logs" "$WORK/html"
if command -v envsubst >/dev/null 2>&1; then
  envsubst '${SERENITY_API_UPSTREAM}' <"$TEMPLATE" >"$WORK/conf.d/default.conf"
else
  sed "s|\${SERENITY_API_UPSTREAM}|$SERENITY_API_UPSTREAM|g" "$TEMPLATE" >"$WORK/conf.d/default.conf"
fi
cp "$NGINX_DIR"/*.conf "$WORK/snippets/"

# ── 2. Lo que se comprueba leyendo ───────────────────────────────────────────
if grep -n '\${' "$WORK/conf.d/default.conf"; then
  fail "la plantilla renderizada conserva variables de entorno sin sustituir"
fi
while IFS= read -r included; do
  name="$(basename "$included")"
  [ -f "$NGINX_DIR/$name" ] || fail "la plantilla incluye /etc/nginx/snippets/$name y deploy/nginx no lo tiene"
done < <(grep -ohE 'include /etc/nginx/snippets/[^;]+' "$TEMPLATE" | awk '{print $2}' | sort -u)
for snippet in "$NGINX_DIR"/*.conf; do
  if grep -qE '\$\{[A-Z]' "$snippet"; then
    fail "$(basename "$snippet") lleva variables de entorno: los fragmentos no pasan por envsubst"
  fi
done
csp_line="$(grep -n 'set \$serenity_csp' "$TEMPLATE" | head -1 | cut -d: -f1)"
first_headers="$(grep -n 'snippets/security-headers.conf' "$TEMPLATE" | head -1 | cut -d: -f1)"
[ -n "$csp_line" ] && [ "$csp_line" -lt "$first_headers" ] \
  || fail "\$serenity_csp debe fijarse antes de la primera inclusión de security-headers.conf"
upstream_line="$(grep -n 'set \$api_upstream' "$TEMPLATE" | head -1 | cut -d: -f1)"
first_proxy="$(grep -n 'snippets/api-proxy.conf' "$TEMPLATE" | head -1 | cut -d: -f1)"
[ -n "$upstream_line" ] && [ "$upstream_line" -lt "$first_proxy" ] \
  || fail "\$api_upstream debe fijarse antes de la primera inclusión de api-proxy.conf"

# Paridad entre el límite estrecho y su documentación: cada ruta que la tabla
# de deploy/README.md atribuye a serenity_auth debe casar con la expresión de
# la plantilla, y al revés.
auth_regex="$(grep -oE 'location ~ \^/api/auth/\([^)]*\)' "$TEMPLATE" | sed -E 's/^location ~ //')"
[ -n "$auth_regex" ] || fail "no encuentro el location de serenity_auth en la plantilla"
# nginx usa PCRE; para grep -E basta con quitar el «?:» del grupo sin captura.
auth_ere="${auth_regex//(?:/(}"
readme_row="$(grep -E '^\| `serenity_auth` \|' "$README" || true)"
[ -n "$readme_row" ] || fail "deploy/README.md no documenta la zona serenity_auth"
documented="$(grep -oE '`[^`]+`' <<<"$readme_row" | tr -d '`' | grep -v '^serenity_auth$')"
while IFS= read -r route; do
  path="$route"
  case "$path" in /api/*) ;; *) path="/api/auth/$path" ;; esac
  path="${path%\*}"
  if ! grep -qE "$auth_ere" <<<"$path"; then
    fail "deploy/README.md documenta $route en serenity_auth pero la plantilla no la limita"
  fi
done <<<"$documented"
for route in $(sed -E 's/^\^\/api\/auth\/\((.*)\)$/\1/' <<<"$auth_ere" | tr '|' ' '); do
  short="${route%/}"
  if ! grep -qF "\`$short" <<<"$readme_row" && ! grep -qF "\`$short/*\`" <<<"$readme_row"; then
    fail "la plantilla limita /api/auth/$route en serenity_auth y deploy/README.md no lo dice"
  fi
done
ok "Plantilla de nginx: fragmentos, variables y tabla de límites cuadran ($(wc -l <<<"$documented" | tr -d ' ') rutas estrechas)."

# ── 3. nginx -t en un prefijo que imita la imagen ────────────────────────────
NGINX_BIN="${NGINX_BIN:-}"
if [ -z "$NGINX_BIN" ]; then
  if command -v nginx >/dev/null 2>&1; then
    NGINX_BIN="$(command -v nginx)"
  elif [ -x "$HOME/tools/nginx/nginx" ]; then
    NGINX_BIN="$HOME/tools/nginx/nginx"
  fi
fi
if [ -z "$NGINX_BIN" ]; then
  if [ "${TOOLS_STRICT:-0}" = "1" ]; then
    fail "nginx no está instalado y TOOLS_STRICT=1 exige el ensayo con nginx -t"
  fi
  warn "nginx no está instalado: la plantilla se ha comprobado leyendo, no con nginx -t"
  exit 0
fi

WEBROOT="$REPO_ROOT/apps/web-angular/dist/web/browser"
[ -d "$WEBROOT" ] || WEBROOT="$WORK/html"
# Las rutas absolutas de la imagen se reescriben al prefijo temporal; nada más cambia.
sed -i \
  -e "s|/etc/nginx/snippets/|$WORK/snippets/|g" \
  -e "s|/usr/share/nginx/html|$WEBROOT|g" \
  -e "s|/var/log/nginx/|$WORK/logs/|g" \
  "$WORK/conf.d/default.conf"
# `nginx -t` también intenta abrir los sockets: el 80 exige root, así que el
# ensayo escucha en un puerto alto de loopback (el del humo, o uno cualquiera).
sed -i -e "s|listen 80;|listen 127.0.0.1:${SMOKE_PORT:-18080};|" "$WORK/conf.d/default.conf"
cat >"$WORK/mime.types" <<'EOF'
types {
    text/html html; text/css css; application/javascript js mjs; application/json json map;
    application/manifest+json webmanifest; image/svg+xml svg; image/png png; image/x-icon ico;
    image/webp webp; font/woff2 woff2; font/woff woff; text/plain txt;
}
EOF
# El nginx.conf de la imagen oficial, sin `user` (aquí no somos root) y con
# rutas del prefijo. `include conf.d/*.conf` dentro de http, como allí.
cat >"$WORK/nginx.conf" <<EOF
worker_processes 1;
error_log $WORK/logs/error.log notice;
pid $WORK/nginx.pid;
events { worker_connections 1024; }
http {
    include $WORK/mime.types;
    default_type application/octet-stream;
    client_body_temp_path $WORK/body; proxy_temp_path $WORK/proxy;
    fastcgi_temp_path $WORK/fastcgi; uwsgi_temp_path $WORK/uwsgi; scgi_temp_path $WORK/scgi;
    sendfile on;
    keepalive_timeout 65;
    include $WORK/conf.d/*.conf;
}
EOF
if ! "$NGINX_BIN" -t -q -p "$WORK" -c "$WORK/nginx.conf" 2>"$WORK/nginx-t.log"; then
  cat "$WORK/nginx-t.log" >&2
  fail "nginx -t rechaza la configuración renderizada"
fi
ok "nginx -t acepta la configuración ($("$NGINX_BIN" -v 2>&1 | sed 's/nginx version: //'))."
[ -n "$SMOKE_PORT" ] || exit 0

# ── 4. Humo: nginx delante de la API y la SPA locales ────────────────────────
[ -d "$REPO_ROOT/apps/web-angular/dist/web/browser" ] \
  || fail "--smoke necesita la SPA compilada en apps/web-angular/dist/web/browser (make web-build)"
"$NGINX_BIN" -p "$WORK" -c "$WORK/nginx.conf" -g 'daemon off;' &
NGINX_PID=$!
base="http://127.0.0.1:$SMOKE_PORT"
for _ in $(seq 1 30); do
  curl -sf "$base/healthz" >/dev/null 2>&1 && break
  sleep 0.2
done
curl -sf "$base/healthz" >/dev/null || fail "nginx no responde en $base/healthz"

headers="$(curl -sI "$base/index.html")"
for h in "content-security-policy" "x-frame-options: DENY" "cross-origin-opener-policy: same-origin" "permissions-policy"; do
  grep -qi "$h" <<<"$headers" || fail "falta la cabecera «$h» en /index.html"
done
grep -qiE '^server: nginx\s*$' <<<"$headers" || fail "la cabecera Server anuncia la versión (server_tokens)"
grep -qi 'cache-control: no-cache' <<<"$headers" || fail "/index.html debe ir con Cache-Control: no-cache"
asset="$(find "$WEBROOT" -maxdepth 1 -name 'main-*.js' -printf '%f\n' | head -1)"
curl -sI "$base/$asset" | grep -qi 'immutable' || fail "los bundles con hash deben ir con Cache-Control immutable"
curl -s "$base/contrasena/olvidada" | grep -q '<app-root' || fail "las rutas de la SPA no devuelven index.html"

api_status="$(curl -s -o /dev/null -w '%{http_code}' "$base/api/site")"
[ "$api_status" = "200" ] || fail "/api/site a través de nginx responde $api_status (¿API en $SERENITY_API_UPSTREAM?)"
curl -sI "$base/api/site" | grep -qi 'x-content-type-options' || fail "la API detrás del proxy pierde sus cabeceras"

# Límite estrecho: ráfaga de 10 y luego 429 sin esperar al minuto.
got429=0
for _ in $(seq 1 14); do
  code="$(curl -s -o /dev/null -w '%{http_code}' -X POST "$base/api/auth/password-reset" \
    -H 'Content-Type: application/json' -d '{"identifier":"nadie"}')"
  [ "$code" = "429" ] && got429=1
done
[ "$got429" = 1 ] || fail "14 peticiones seguidas a password-reset no han producido ningún 429 (serenity_auth)"

# Registro de acceso: ni cadena de consulta ni Referer.
curl -s -o /dev/null "$base/correo/contrasena?token=SECRETO-QUE-NO-DEBE-VERSE" -H "Referer: $base/correo/contrasena?token=OTRO-SECRETO"
curl -s -o /dev/null "$base/api/search?q=palabra-privada"
sleep 0.3
if grep -qE 'SECRETO|palabra-privada|token=' "$WORK/logs/access.log"; then
  grep -E 'SECRETO|palabra-privada|token=' "$WORK/logs/access.log" >&2
  fail "el registro de acceso escribe cadenas de consulta o Referer (S-19)"
fi
grep -q '"GET /correo/contrasena HTTP/1.1"' "$WORK/logs/access.log" || { cat "$WORK/logs/access.log" >&2; fail "el registro de acceso no tiene el formato serenity"; }
ok "Humo de nginx en $base: cabeceras, caché, SPA, proxy, 429 del límite estrecho y registro sin secretos."
