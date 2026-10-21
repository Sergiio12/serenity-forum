# syntax=docker/dockerfile:1
#
# Imagen de la SPA de Serenity (Angular) servida por nginx.
#
# Se construye desde la raíz del repositorio:
#
#   docker build -f deploy/web.Dockerfile -t serenity-web .
#
# Dos etapas: Node 22 compila el build de producción (`ng build`, con los
# presupuestos de tamaño de angular.json como puerta) y nginx sirve el
# resultado. La misma imagen hace de proxy inverso de `/api` hacia la API, de
# modo que el navegador habla con un solo origen y no hay CORS que configurar:
# es la disposición que el dev-server reproduce con proxy.conf.json.
#
# La configuración de nginx es una plantilla (deploy/nginx/default.conf.template)
# que la imagen oficial rellena al arrancar con `envsubst`: la dirección de la
# API se declara con SERENITY_API_UPSTREAM (por defecto `api:8080`, el nombre
# del servicio en compose.yml).

ARG NODE_IMAGE=node:22-alpine
ARG NGINX_IMAGE=nginx:1.28-alpine

# ── 1. Build de producción ───────────────────────────────────────────────────
FROM ${NODE_IMAGE} AS build
WORKDIR /workspace
COPY apps/web-angular/package.json apps/web-angular/package-lock.json apps/web-angular/.npmrc ./
RUN --mount=type=cache,target=/root/.npm \
    npm ci --no-audit --no-fund
COPY apps/web-angular/ ./
RUN npm run build

# ── 2. Servidor ──────────────────────────────────────────────────────────────
FROM ${NGINX_IMAGE}

LABEL org.opencontainers.image.title="Serenity Forum web" \
      org.opencontainers.image.description="SPA del foro de salud mental Serenity, servida por nginx con proxy a la API" \
      org.opencontainers.image.source="https://github.com/Sergiio12/serenity-forum" \
      org.opencontainers.image.licenses="AGPL-3.0-only"

# El builder `application` de Angular deja la SPA en dist/web/browser (el
# directorio dist/web contiene además 3rdpartylicenses.txt y el índice de
# rutas prerenderizadas, que no se sirven).
COPY --from=build /workspace/dist/web/browser/ /usr/share/nginx/html/
COPY deploy/nginx/default.conf.template /etc/nginx/templates/default.conf.template
# Los fragmentos que incluye la plantilla no llevan variables de entorno y van
# fuera de conf.d/ (nginx.conf incluye conf.d/*.conf en el contexto http).
COPY deploy/nginx/security-headers.conf deploy/nginx/api-proxy.conf /etc/nginx/snippets/

ENV SERENITY_API_UPSTREAM=api:8080

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
    CMD wget -q -O /dev/null http://localhost/healthz || exit 1
