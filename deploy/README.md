# Despliegue en contenedores

Lo que hace falta para poner Serenity en un servidor con Docker: dos imágenes,
un fichero de compose y una decena de variables.

```
deploy/
  api.Dockerfile                 API (Maven → jar por capas → JRE 21 de Temurin)
  web.Dockerfile                 SPA (Node 22 → build de producción → nginx)
  nginx/default.conf.template    SPA + proxy inverso de /api (SSE incluido)
  compose.yml                    api + web + volumen de datos H2
  compose.postgres.yml           override opcional con PostgreSQL 16
  data-backup.sh                 copia verificada del volumen de datos (H2 + avatares)
  postgres-backup.sh             dump verificado de PostgreSQL
  .env.example                   variables; copiar a deploy/.env
```

## Arranque

```bash
cp deploy/.env.example deploy/.env
# Rellenar SERENITY_JWT_SECRET (p. ej. `openssl rand -base64 48`) y
# SERENITY_PUBLIC_BASE_URL con la URL que verá la gente.
docker compose -f deploy/compose.yml up --build -d
docker compose -f deploy/compose.yml logs -f api      # «Started ForumApplication»
```

El foro responde en `http://localhost:8080/` (o el puerto de
`SERENITY_HTTP_PORT`). **La primera cuenta que se registre en un foro vacío es
la administradora**; a partir de la segunda todas nacen como miembros y los
roles solo cambian desde la administración. Regístrate tú antes de compartir
la dirección: con la cuenta creas los grupos y tableros, cierras el registro o
lo pones en modo privado con invitaciones, y promocionas al equipo.

## Qué contiene cada imagen

**`api.Dockerfile`.** Tres etapas. La primera resuelve las dependencias de
Maven a partir del `pom.xml` solo, para que un cambio en el código no vuelva a
descargarlas. La segunda compila (Checkstyle corre en la fase `validate` del
pom), empaqueta el jar y lo extrae por capas con `java -Djarmode=tools … extract
--layers`, la herramienta del propio Spring Boot: dependencias, cargador,
dependencias *snapshot* y aplicación acaban en capas de imagen separadas, y
un despliegue nuevo solo transfiere la última. La imagen final es
`eclipse-temurin:21-jre-noble` con un usuario sin privilegios, el volumen
`/app/data` para la base H2 y `SPRING_PROFILES_ACTIVE=prod`. El override
`compose.postgres.yml` sustituye este perfil por `prod,postgres` y conserva el
mismo volumen para los avatares.

> **Si un despliegue sobre PostgreSQL anterior a la 2.104.3 no llegó a arrancar**:
> la migración V27 del dialecto PostgreSQL tenía una grafía de H2 y fallaba en
> todas las instalaciones. PostgreSQL ejecuta cada migración en una transacción,
> así que Flyway la deshizo sin dejar fila en `flyway_schema_history`: basta con
> actualizar la imagen y arrancar; V27 y las siguientes se aplican entonces. No
> hace falta `flyway repair` ni tocar la base a mano.

Las pruebas no se ejecutan dentro de la imagen: la puerta de calidad es
`make check` antes de cada push ([ADR 0009](../docs/adr/0009-actions-desactivado-verificacion-local.md)).
La construcción necesita Maven Central; no usa el bundle offline de
`scripts-agent-ai/`, que existe para los entornos sin red.

**`web.Dockerfile`.** Node 22 hace `npm ci` y `npm run build` (los presupuestos
de tamaño de `angular.json` siguen siendo puerta) y nginx 1.28 sirve
`dist/web/browser`. La misma imagen es el proxy inverso de `/api` hacia el
contenedor de la API: el navegador ve un solo origen, igual que con
`proxy.conf.json` en desarrollo, y no hay CORS que declarar.

La configuración de nginx es una plantilla que la imagen oficial rellena al
arrancar con `envsubst`; la única variable es `SERENITY_API_UPSTREAM`
(`api:8080` por defecto). La SPA se puede instalar como PWA: el manifiesto y
los iconos se sirven desde la raíz, `sw.js` se comprueba sin caché entre
releases y el worker conserva solo lecturas públicas anónimas. La caché nunca
recibe peticiones con `Authorization`, por lo que no convierte un navegador
compartido en una fuga de mensajes privados. Tres decisiones que no son de
adorno:

- `proxy_buffering off` y `proxy_read_timeout 1h` en `/api/`: las
  notificaciones en directo son un flujo SSE (`GET /api/notifications/stream`)
  y con los valores por defecto nginx retendría los eventos y cortaría la
  conexión al minuto.
- `resolver 127.0.0.11` con el *upstream* en una variable: nginx resuelve el
  nombre del servicio en cada petición y arranca aunque la API aún no tenga
  dirección (con un `proxy_pass` literal, un nombre sin resolver impide
  arrancar).
- Los bundles con hash en el nombre se cachean un año como inmutables;
  `index.html` nunca, o la SPA seguiría cargando la versión anterior tras un
  despliegue.

**`compose.yml`.** `api` no publica puertos: solo `web` escucha fuera. `web`
espera a que la sonda de `api` (`GET /api/health/ready`) confirme liveness y
conexión de base de datos. El volumen
`serenity-data` guarda la base H2 y los avatares en `/app/data/avatars`;
respaldar el volumen conserva ambas cosas y borrarlo es borrar el foro.

## Variables

| Variable | Obligatoria | Qué es |
|---|---|---|
| `SERENITY_JWT_SECRET` | sí | Clave de firma de las sesiones (≥ 32 bytes; 64 caracteres aleatorios). Cambiarla cierra todas las sesiones. Con `prod` o `postgres` activos la API no arranca si es la clave de desarrollo de `application.yml` (S-66). |
| `SERENITY_PUBLIC_BASE_URL` | sí | URL pública del foro; con ella se construyen los enlaces del RSS. |
| `SERENITY_HTTP_PORT` | no (8080) | Puerto del anfitrión en el que escucha nginx. |
| `SERENITY_TRUSTED_PROXY_HOPS` | no (1) | Saltos de proxy de confianza delante de la API. nginx es uno; con un proxy o CDN delante, 2. Se traduce a `serenity.security.trusted-proxy-hops`. |
| `SERENITY_WEBAUTHN_RP_ID` | no (host de `SERENITY_PUBLIC_BASE_URL`) | Dominio (*relying party id*) de las llaves de acceso (ADR 0043). Solo si el foro se sirve desde varios subdominios y se quiere el registrable común. Cambiarlo invalida las llaves ya registradas. |
| `SERENITY_WEBAUTHN_ORIGINS` | no (`SERENITY_PUBLIC_BASE_URL`) | Orígenes `https://host[:puerto]` desde los que se aceptan las firmas, separados por comas. |
| `SERENITY_PASSWORD_COST` | no (12) | Coste BCrypt (log2 de rondas, 4..31) de los hashes nuevos; los antiguos se recalculan al entrar su dueño. |
| `SERENITY_VERSION` | no (`local`) | Etiqueta de las imágenes. |
| `TZ` | no (`Europe/Madrid`) | Zona horaria de la API (cumpleaños, sellos legibles). |
| `SERENITY_PUSH_ENABLED` | no (`false`) | Activa Web Push solo con un par VAPID completo. Sin él se mantiene SSE. |
| `SERENITY_PUSH_VAPID_PUBLIC_KEY` | no | Clave pública P-256 VAPID en base64url, también enviada al navegador. |
| `SERENITY_PUSH_VAPID_PRIVATE_KEY` | no | Escalar privada P-256 VAPID en base64url; secreto, nunca Git ni logs. |
| `SERENITY_PUSH_VAPID_SUBJECT` | no (`mailto:admin@example.org`) | Contacto del operador incluido en el JWT VAPID. |
| `SERENITY_PUSH_TTL_SECONDS` | no (`60`) | Tiempo que el proveedor puede retener un aviso pendiente. |
| `SERENITY_MAIL_HOST` | no (vacío) | Relé SMTP para el resumen semanal por correo (ADR 0024). Vacío, no hay remitente y Ajustes no ofrece la opción. |
| `SERENITY_MAIL_PORT` | no (`587`) | Puerto del relé. |
| `SERENITY_MAIL_USERNAME` / `SERENITY_MAIL_PASSWORD` | no | Credenciales del relé; con usuario vacío no se autentica. La contraseña es secreto: nunca Git ni logs. |
| `SERENITY_MAIL_STARTTLS` | no (`true`) | Exige STARTTLS; déjalo en `true` salvo relé local de pruebas. |
| `SERENITY_MAIL_FROM` | no (`no-reply@example.org`) | Remitente de los correos. |
| `SERENITY_MAIL_DIGEST_ENABLED` | no (`false`) | Enciende el envío programado. Con `false` el circuito sigue completo (confirmación, baja y «Enviar el resumen ahora» en Administración) pero los lunes no sale nada solo. |
| `SERENITY_MAIL_DIGEST_CRON` | no (`0 0 9 * * MON`) | Cuándo corre el envío (cron de Spring, zona `TZ`). |
| `SERENITY_MAIL_DIGEST_MAX_PER_RUN` | no (`500`) | Tope de destinatarios por ejecución; el resto espera a la siguiente. |
| `SERENITY_AI_ENABLED` | no (`true`) | Pasarela de IA (ADR 0014). En `false` las señales de apoyo las decide el léxico a secas. |
| `SERENITY_AI_ALLOW_EXTERNAL` | no (`false`) | Llave para registrar proveedores que saquen texto del servidor. Cerrada, un proveedor externo impide el arranque. Abrirla es una decisión del propietario con su propio ADR. |
| `SERENITY_AI_TIMEOUT_MILLIS` | no (`250`) | Presupuesto por llamada al clasificador; agotado, responde el léxico. |
| `SERENITY_METRICS_TOKEN` | no (vacío) | Abre `GET /api/metrics` (Prometheus, ADR 0015) a quien lo envíe como `Bearer`. Vacío, la ruta responde 404. Secreto de operador: no es una cuenta del foro ni la sustituye. |
| `SERENITY_AVATAR_DIRECTORY` | no (`/app/data/avatars`) | Directorio persistente de los JPEG normalizados; debe estar dentro de un volumen respaldado. |
| `SERENITY_AVATAR_MAX_BYTES` | no (`1048576`) | Límite por archivo; la UI muestra 1 MiB y nginx deja margen para multipart. |
| `SERENITY_AVATAR_MAX_PIXELS` | no (`4194304`) | Presupuesto de píxeles antes de decodificar la imagen. |
| `SERENITY_AVATAR_MAX_DIMENSION` | no (`512`) | Dimensión máxima que se conserva al normalizar. |
| `POSTGRES_DB` | no (`serenity`) | Base del servicio PostgreSQL del override. |
| `POSTGRES_USER` | no (`serenity`) | Usuario del servicio PostgreSQL del override. |
| `POSTGRES_PASSWORD` | solo con el override | Contraseña del servicio PostgreSQL; obligatoria y solo en `deploy/.env`. |
| `SPRING_PROFILES_ACTIVE` | no (`prod` en H2) | Usa `prod,postgres` con `compose.postgres.yml` o una base externa. |
| `SERENITY_BACKUP_DIR` | no (`./backups`) | Directorio del dump creado por `postgres-backup.sh`; debe estar fuera de Git. |
| `SERENITY_BACKUP_RETENTION_DAYS` | no (`14`) | Días de retención local del script de backup. |

### Generar el par VAPID

El contenedor no genera claves al arrancar: así un redeploy no invalida las
suscripciones de todos los navegadores. Node 22 (la misma versión del build de
la SPA) puede generar el par y expresarlo directamente en el formato que pide
el `.env`:

```bash
node <<'NODE'
const { generateKeyPairSync } = require('node:crypto');
const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const pub = publicKey.export({ format: 'jwk' });
const priv = privateKey.export({ format: 'jwk' });
const join = (a, b) => Buffer.concat([Buffer.from([4]), Buffer.from(a, 'base64url'), Buffer.from(b, 'base64url')]).toString('base64url');
console.log('SERENITY_PUSH_VAPID_PUBLIC_KEY=' + join(pub.x, pub.y));
console.log('SERENITY_PUSH_VAPID_PRIVATE_KEY=' + priv.d);
NODE
```

Copia esas dos líneas a `deploy/.env`, añade un `mailto:` real en
`SERENITY_PUSH_VAPID_SUBJECT` y establece `SERENITY_PUSH_ENABLED=true`. Mantén
la clave privada solo en el secreto del despliegue. El protocolo descarta
endpoints que respondan 404/410; una caída temporal del proveedor no hace
fallar publicaciones ni borra el aviso in-app.

### PostgreSQL opcional

H2 continúa siendo el despliegue por defecto. Para usar PostgreSQL 16 en el
mismo compose, copia las variables de `deploy/.env.example`, define
`POSTGRES_PASSWORD` y arranca con el override:

```bash
docker compose -f deploy/compose.yml -f deploy/compose.postgres.yml \
  --profile postgres up --build -d
docker compose -f deploy/compose.yml -f deploy/compose.postgres.yml \
  --profile postgres logs -f api
```

El override crea el volumen `serenity-postgres`, espera a `pg_isready` y activa
`SPRING_PROFILES_ACTIVE=prod,postgres`. El perfil del API usa el driver JDBC de
PostgreSQL, `ddl-auto: validate` y una copia dialectal de las 57 migraciones
Flyway en `db/migration-postgres`; las migraciones H2 por defecto no se editan.
Las credenciales se pasan solo por variables (`POSTGRES_DB`, `POSTGRES_USER`,
`POSTGRES_PASSWORD`). Para una base PostgreSQL externa se puede omitir el
servicio `postgres` y declarar `SERENITY_DB_URL`, `SERENITY_DB_USERNAME` y
`SERENITY_DB_PASSWORD` junto con `SPRING_PROFILES_ACTIVE=prod,postgres`.

El perfil `postgres` por sí solo no crea el foro de demostración (seis cuentas
con contraseña publicada, `admin` incluida): un entorno de desarrollo contra
PostgreSQL lo pide con `SERENITY_SEED_DEMO_DATA=true`, y con `prod` activo la
semilla se ignora aunque la variable lo diga (S-68).

Para otra base de datos, `SERENITY_DB_URL`, `SERENITY_DB_USERNAME` y
`SERENITY_DB_PASSWORD` se leen tal cual (`application-prod.yml`).

### Backup y restauración del volumen de datos (H2 y avatares)

En el despliegue por defecto todo lo persistente vive en el volumen
`serenity-data`: la base H2 (`serenity.mv.db`) y los avatares. H2 escribe en el
fichero mientras la API está viva, así que una copia en caliente puede no abrir.
`deploy/data-backup.sh` detiene la API el tiempo justo (unos segundos; nginx
responde mientras tanto con su página de «no disponible»), empaqueta el volumen
con la propia imagen de la API, comprueba que el archivo se lee, escribe un
checksum SHA-256 y arranca la API de nuevo aunque algo falle por el camino:

```bash
SERENITY_BACKUP_DIR=/srv/serenity/backups \
SERENITY_BACKUP_RETENTION_DAYS=14 \
deploy/data-backup.sh
```

Para restaurar, detén la API, vacía el volumen y vuelca el archivo con la
misma imagen; conserva antes una copia del estado actual:

```bash
docker compose -f deploy/compose.yml stop api
docker compose -f deploy/compose.yml run --rm --no-deps --entrypoint sh -T api \
  -c 'cd /app/data && rm -rf ./* && tar xzf -' \
  < /srv/serenity/backups/serenity-data-YYYYMMDDTHHMMSSZ.tar.gz
docker compose -f deploy/compose.yml start api
```

Flyway valida al arrancar que el esquema restaurado coincide con el de la
imagen: restaurar una copia antigua en una imagen más nueva aplica las
migraciones pendientes; restaurar una copia nueva en una imagen antigua no
arranca, y es la señal correcta. Con PostgreSQL este mismo script sigue
cubriendo los avatares; la base se respalda con el siguiente.

### Backup y restauración de PostgreSQL

Con el stack PostgreSQL en marcha, `deploy/postgres-backup.sh` genera un dump
lógico en formato custom, verifica que `pg_restore` puede leer su catálogo y
escribe un checksum SHA-256:

```bash
SERENITY_BACKUP_DIR=/srv/serenity/backups \\
SERENITY_BACKUP_RETENTION_DAYS=14 \\
deploy/postgres-backup.sh
```

La contraseña se lee dentro del contenedor y no se añade a los argumentos del
proceso del anfitrión. Los dumps deben quedar fuera de Git y con permisos
privados. El script respalda la base PostgreSQL; los avatares están en el
volumen `serenity-data` y requieren además una instantánea o copia de ese
volumen.

Para restaurar, detén primero la API y la SPA para que ninguna transacción
compita con la operación, y conserva una copia del dump actual:

```bash
docker compose -f deploy/compose.yml -f deploy/compose.postgres.yml \\
  --profile postgres stop api web
docker compose -f deploy/compose.yml -f deploy/compose.postgres.yml \\
  --profile postgres exec -T postgres sh -c \\
  'pg_restore --clean --if-exists --no-owner --no-acl --exit-on-error --dbname="$POSTGRES_DB" -' \\
  < /srv/serenity/backups/serenity-postgres-YYYYMMDDTHHMMSSZ.dump
docker compose -f deploy/compose.yml -f deploy/compose.postgres.yml \\
  --profile postgres start api web
```

Después de restaurar, la API vuelve a ejecutar la validación Flyway/JPA durante
el arranque. La restauración debe probarse periódicamente en una base aislada,
no solo conservar los ficheros.

## Detrás de otro proxy (TLS)

Este compose sirve HTTP. Lo habitual es poner delante el proxy del servidor
(Caddy, Traefik, otro nginx) que termine TLS y pase a `web` por el puerto
publicado. En ese caso: `SERENITY_TRUSTED_PROXY_HOPS=2`,
`SERENITY_PUBLIC_BASE_URL=https://…` y, si el proxy exterior reescribe
cabeceras, que conserve `X-Forwarded-For` y `X-Forwarded-Proto`.

## Endurecimiento del borde y de los contenedores (v2.119.0)

**nginx.** `server_tokens off`; las cabeceras de seguridad viven en
`nginx/security-headers.conf` y se incluyen en el `server` y en cada
`location` que declara su propio `add_header` (nginx descarta las heredadas al
declarar una nueva). Límite de peticiones por dirección con `limit_req`:

| Zona | Rutas | Tasa | Ráfaga | Respuesta |
| --- | --- | --- | --- | --- |
| `serenity_auth` | `/api/auth/login`, `login/verify`, `register`, `verify-email`, `password-reset`, `password-reset/confirm`, `change-password`, `logout-sessions`, `2fa/*` | 20/min | 10 | 429 |
| `serenity_api` | el resto de `/api/` (incluidos `/api/auth/me` y `username-available`, que la SPA llama a menudo) | 30/s | 60 | 429 |

**Registro de acceso** (v2.125.0, S-19): el `server` escribe `access.log` con el
formato propio `serenity` —método, ruta **sin cadena de consulta**, protocolo,
estado, bytes y agente— en lugar del `main` de la imagen oficial. Los enlaces
de los correos (`/correo/verificar?token=`, `/correo/contrasena`, `/correo/confirmar`, `/correo/baja`)
llevan su token en la URL y la SPA lo reenvía como `Referer` de la llamada a la
API; la búsqueda viaja en `?q=`. Nada de eso debe quedar en un fichero que se
rota, se copia y se lee fuera del alcance del borrado de datos. Si pones otro
proxy delante, aplica el mismo criterio a su registro. La ruta se recorta de
`$request_uri` con un `map`, no se toma de `$uri`: tras `try_files` ese valor
es ya `/index.html` y todas las rutas de la SPA se anotarían igual.

**Ensayo sin Docker** (v2.127.0): `make nginx-check` renderiza la plantilla
como lo hace la imagen (`envsubst` solo de `SERENITY_API_UPSTREAM`), comprueba
leyendo que los fragmentos incluidos existen, que no queda ninguna variable sin
sustituir y que la tabla de arriba y la expresión del `location` estrecho
nombran las mismas rutas, y pasa el resultado por `nginx -t` dentro de un
prefijo temporal que imita el de la imagen (el binario del sistema, `NGINX_BIN`
o `~/tools/nginx/nginx`; sin ninguno avisa y pasa, la CI lo exige). Con
`NGINX_SMOKE_PORT=18081` (y `SERENITY_API_UPSTREAM=127.0.0.1:8080` apuntando a
una API local, más la SPA compilada con `make web-build`) además lo arranca
unos segundos y comprueba lo prometido: cabeceras de endurecimiento y `Server`
sin versión, `no-cache` en `index.html` e `immutable` en los bundles, rutas de
la SPA servidas por `index.html`, proxy a la API con sus cabeceras, `429` del
límite estrecho tras la ráfaga y un registro de acceso sin cadena de consulta
ni `Referer`. Lo que sigue necesitando un host con Docker es `docker compose
config` y la imagen real; el resto ya no.

Son techos por dirección IP de cliente **tal como la ve nginx**. Detrás de un
CDN o de otro proxy, todo el tráfico llega desde unas pocas direcciones y el
límite castigaría a todo el mundo: en ese caso añade al `server` un bloque
`real_ip` (`set_real_ip_from <red del proxy>; real_ip_header X-Forwarded-For;
real_ip_recursive on;`) o sube las tasas en `default.conf.template`. Una
comunidad grande con muchos miembros tras una misma NAT (un campus, una
oficina) puede necesitar `serenity_api` en 60 r/s. Los 429 quedan en el log
de errores de nginx con nivel `warn`; si aparecen en navegación normal, la
tasa está baja.

**Contenedores.** Los dos servicios corren con `no-new-privileges` y
`cap_drop: ALL`. La API tiene además el sistema de ficheros de solo lectura
(`read_only: true`): escribe únicamente en el volumen `/app/data` (H2,
avatares) y en `/tmp` (tmpfs de 256 MB para Tomcat y el JDK). La web recupera
las cuatro capacidades que la imagen oficial de nginx necesita para arrancar
como root y bajar al usuario `nginx` (`CHOWN SETGID SETUID NET_BIND_SERVICE`);
no puede ser `read_only` porque la imagen renderiza su configuración en
`/etc/nginx/conf.d` al arrancar. Si tras actualizar la API no arranca con un
`Read-only file system` en el log, la salida inmediata es poner
`read_only: false` en `compose.yml` y abrir una incidencia con la ruta que
intentó escribir; la configuración vuelve a ser la de la 2.118.

**Contraseñas.** El coste BCrypt es 12 por defecto
(`SERENITY_PASSWORD_COST`, rango 4..31). Cada inicio de sesión cuesta
unos 250 ms de CPU a 12; en una máquina muy justa puede bajarse a 11 sin tocar
las cuentas existentes: los hashes se recalculan solos, al coste vigente, la
próxima vez que su dueño entra.

## Monitorización (Prometheus)

`compose.yml` ya declara el `healthcheck` sobre `GET /api/health/ready`; para
las métricas basta definir `SERENITY_METRICS_TOKEN` en `deploy/.env` (desde
2.94.0 compose lo reenvía al contenedor; antes se documentaba pero no llegaba) y
apuntar el raspador **a la red interna**, no a nginx: `api:8080` solo es
alcanzable desde contenedores de la misma red de compose, así que el token no
viaja por la puerta pública aunque esta también lo aceptaría.

```yaml
# prometheus.yml, en un servicio añadido a la red `serenity_default`
scrape_configs:
  - job_name: serenity
    scrape_interval: 15s
    metrics_path: /api/metrics
    authorization:
      type: Bearer
      credentials_file: /run/secrets/serenity_metrics_token
    static_configs:
      - targets: ["api:8080"]
```

Las familias expuestas y unas reglas de alerta de ejemplo (caída, 5xx, fuerza
bruta en el login, cortacircuitos de IA, cola de auditoría) están en
`docs/API.md`, sección `/metrics`. `make deploy-env-check` comprueba que ninguna
variable de `.env.example` se quede sin reenviar.

## Lo que se ha verificado y lo que no

Sin Docker en el entorno donde se escribió esto, se ha comprobado lo que se
podía sin él, con los mismos valores que reciben los contenedores:

- La API arranca con el perfil `prod` y **solo variables de entorno**
  (`SPRING_PROFILES_ACTIVE`, `SERENITY_JWT_SECRET`, `SERENITY_PUBLIC_BASE_URL`,
  `SERENITY_DB_URL` a una ruta absoluta, `SERENITY_SECURITY_TRUSTEDPROXYHOPS=1`,
  `TZ`): 49 migraciones aplicadas sobre un esquema vacío, `/api/health` y `/api/health/ready` en
  200, ninguna cuenta sembrada. La primera cuenta
  registrada nace `ADMIN` y
  crea un grupo (201); la segunda nace `MEMBER`. Con un salto de confianza,
  dos registros con la misma `X-Forwarded-For` aparecen como cuentas
  relacionadas, es decir, la API lee la dirección del cliente a través del
  proxy.
- El build de producción de la SPA deja `dist/web/browser` con `index.html`,
  los bundles con hash y `assets/`, que es lo que copia `web.Dockerfile`.
- La plantilla de nginx, rellenada como lo hace la imagen, y los dos
  fragmentos de `nginx/` son sintácticamente válidos y cada directiva está en
  el contexto que admite (`crossplane parse --strict`, repetido en la 2.119.0
  con `limit_req` y los fragmentos); los dos Dockerfile y el compose se
  analizan sin errores.
- Las etiquetas `maven:3.9-eclipse-temurin-21`, `eclipse-temurin:21-jre-noble`,
  `node:22-alpine` y `nginx:1.28-alpine` existen en Docker Hub a fecha de hoy.

**No verificado**: `docker build` y `docker compose up` reales, el
`HEALTHCHECK` dentro de las imágenes, el comportamiento del proxy con tráfico
SSE y, desde la 2.119.0, el arranque de la API con `read_only: true` y las
tasas de `limit_req` con tráfico real. Es lo primero que hay que hacer en una máquina con Docker, y el
resultado debe anotarse en el CHANGELOG.
