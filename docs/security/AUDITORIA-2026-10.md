# Auditoría de seguridad — 2026-10-10 (v2.106.0)

Revisión completa del proyecto antes de abrir las áreas nuevas de la hoja de
ruta (cobertura JaCoCo, resumen semanal por correo, índice de búsqueda propio,
i18n). Alcance: API Java (configuración, autenticación, autorización, entrada,
salida, dependencias), SPA Angular (saneado, sesión, redirecciones, build),
despliegue (`deploy/`: imágenes, compose, nginx) y la cadena de verificación.
Método: lectura del código y la configuración, barrido sistemático de patrones
(SQL nativo, `innerHTML`, aleatoriedad, registros, secretos), cruce de cada
jar del backend con la GitHub Advisory Database y comprobación de cada
endpoint anotado contra la lista de rutas públicas.

Clasificación: CRÍTICO / ALTO / MEDIO / BAJO, por impacto real en esta
aplicación (no por la puntuación genérica del aviso).

## Resumen

| Nivel | Hallazgos | Estado tras esta ronda |
| --- | --- | --- |
| CRÍTICO | 1 — backend quince parches de Spring Boot por detrás, con avisos críticos abiertos en Tomcat, Spring Security y Jackson | corregido en el pom (3.5.16 + Tomcat 10.1.58, Jackson 2.21.7, pgjdbc 42.7.14); verificación de compilación y suite delegada a la CI (ver «Límites») |
| ALTO | 1 — ninguna puerta vigilaba las dependencias Maven (la de npm estaba verde mientras tanto) | corregido: `check-maven` en `tools/deps-audit`, job `Avisos Maven` en la CI, `make deps-check-maven` |
| ALTO | 1 — Spring Boot 3.5 ha cerrado su soporte OSS (último parche 3.5.16, 2026-06-25); dos avisos de Spring Framework 6.2 no tienen corrección en esa línea | no aplican a esta API (sin vistas); aceptados con fecha; la salida real es Spring Boot 4 → BACKLOG B-38 |
| MEDIO | 1 — la SPA se servía sin Content-Security-Policy | corregido: CSP estricta en nginx; `inlineCritical` apagado para que el build no inyecte scripts en línea |
| MEDIO | 1 — el endpoint Web Push admitía cualquier host HTTPS:443 (SSRF ciega hacia la red interna, con cuerpo cifrado) | corregido: solo nombres públicos (sin literales IP, `localhost`, `.local`, `.internal`…) |
| BAJO | 4 — observaciones sin cambio de código (abajo) | documentadas |

Lo que **no** se encontró, y se buscó a propósito: inyección SQL (las ocho
consultas nativas usan parámetros con nombre; no hay concatenación ni
`JdbcTemplate` con entrada del usuario), XSS (todo `[innerHTML]` pasa por
`escapeHtml` y produce solo `<strong>/<em>/<code>/<a class="mention">`;
Angular sanea encima), IDOR (cada controlador no público obtiene el principal
y los servicios revalidan pertenencia: conversaciones, marcadores, muro,
apelaciones, exportación, borrado), escalada por anotaciones
(`@PreAuthorize` solo en `RelatedAccountsController`, sin jerarquías
genéricas; el resto es `permissionService.require(...)` explícito por
endpoint), filtración en errores (`RestExceptionHandler` devuelve mensajes
fijos; `include-message: never` en `prod`), secretos en el repositorio
(ninguno; los de `application.yml` solo valen fuera del perfil `prod`, que
los exige por variable), redirecciones abiertas (`safeReturnUrl` en la SPA),
aleatoriedad débil (`SecureRandom` en TOTP, tickets SSE y desafíos; `UUID`
para claves públicas), traversal en avatares (clave generada en servidor,
imagen re-codificada a JPEG, `Content-Type` fijo), límites de memoria en los
limitadores (20 000 claves / 32 ámbitos con desalojo) y registro de datos
sensibles (ninguna traza con contraseñas, tokens ni correos).

## Hallazgos

### S-01 · CRÍTICO · Dependencias del backend con avisos abiertos

**Problema.** El `parent` era Spring Boot 3.5.4 (2025-07-24). La línea 3.5
publicó doce parches más hasta 3.5.16 (2026-06-25). Cruzando cada jar del
paquete con la GitHub Advisory Database (`gh api /advisories?ecosystem=maven&affects=…`,
2026-10-10) salían **73 avisos sobre 31 coordenadas: 9 críticos, 27 altos**.
Los que de verdad tocan a esta API:

| Componente (versión) | Aviso | Por qué importa aquí |
| --- | --- | --- |
| spring-security-web 6.5.2 | CVE-2026-22732 (crítico): cabeceras HTTP no escritas en algunas condiciones | la API escribe las suyas en `SecurityHeadersFilter`, pero las de Spring Security (y `Cache-Control`) dependían del mecanismo afectado |
| spring-security-core 6.5.2 | CVE-2025-41248 (alto): elusión de `@PreAuthorize` en jerarquías genéricas | no aplica hoy (una sola anotación, clase concreta), pero es una trampa para el siguiente controlador |
| jackson-core / databind 2.19.2 | CVE-2026-89407, -89425, -68494, -91776, -91777… (altos): DoS por números largos, tokens inválidos, referencias | **sí aplica**: todo el JSON de entrada pasa por Jackson, sin autenticación en registro y acceso |
| tomcat-embed-core 10.1.43 | CVE-2026-43515, -65182, -65905, -68525 (críticos: restricciones de seguridad, DIGEST/FORM), -43513 (alto: smuggling), -41284 | los de autenticación de contenedor no aplican (la app no usa `web.xml`); el smuggling sí, detrás de nginx |
| spring-core / spring-webmvc 6.2.9 | CVE-2025-41249 (alto, anotaciones), CVE-2026-41845 (alto, DoS recursos versionados), SpEL DoS | anotaciones: misma observación que Security; SpEL no recibe entrada del usuario |
| spring-data-commons 3.5.2 | CVE-2026-41695/41716 (altos): cachés sin límite con rutas de propiedad externas | la API no enlaza `Sort`/`Pageable` de la petición (clase `Pagination` propia) → no aplica, se corrige igual |
| postgresql 42.7.7 | CVE-2026-54291, -42198 (altos): SCRAM | lado cliente contra la propia base; impacto bajo, se corrige igual |
| spring-boot 3.5.4 | CVE-2026-40973 (alto): directorio temporal predecible | bajo en contenedor con usuario propio; se corrige igual |

**Causa.** El proyecto vigilaba npm (`.deps-audit.json`) y nada vigilaba Maven;
Dependabot está apuntado a `main` (y la CI apagada, ADR 0009).

**Corrección.** `apps/api-java/pom.xml`: `parent` 3.5.16 (gestiona Spring
Framework 6.2.19, Spring Security 6.5.11, Spring Data 2025.0.13, Hibernate
6.6.53, Jackson 2.21.4, Tomcat 10.1.55, Logback 1.5.34, pgjdbc 42.7.11) y
tres propiedades por encima del BOM, del mismo menor, para cerrar lo que el
BOM todavía deja: `tomcat.version` 10.1.61 (10.1.58, la que citaba el aviso, fue una votación fallida sin artefacto en Central; corregido en 2.118.1), `jackson-bom.version` 2.21.7,
`postgresql.version` 42.7.14. Con esa lista, la misma consulta devuelve **2
avisos, los dos de Spring Framework 6.2 sin corrección en su línea** (S-03).

**Límites.** Este entorno no alcanza Maven Central: el pom no se ha compilado
aquí con 3.5.16 (la suite local sigue corriendo contra el paquete offline de
3.5.4, que `bootstrap-deps.sh` ya marca como desfasado). La verificación de
compilación, Checkstyle, 480 pruebas H2 y smoke de PostgreSQL con las
versiones nuevas la hace la CI (`mvn build`, `Tests Java`, `PostgreSQL 16`), y
el paquete offline se regenera con `deps-cache.yml`. Es un salto de parche
dentro de 3.5 (sin cambios de API declarados en las notas de 3.5.5…3.5.16);
el riesgo residual es de comportamiento, no de compilación, y la suite es la
red.

### S-02 · ALTO · Sin puerta de avisos para Maven

**Problema.** `make deps-check` y el job `npm audit` solo juzgaban la SPA. El
backend podía acumular críticos con todo en verde (y lo hizo).

**Corrección.** `tools/deps-audit` gana la orden `check-maven`: lee
`mvn dependency:list` (o una coordenada por línea), consulta la GitHub
Advisory Database por lotes (`affects=g:a@v`), cruza los rangos y aplica la
**misma política** (`.deps-audit.json`: umbral `high`, excepciones con motivo
y fecha; cada grupo declara ahora su `ecosystem`). Nuevo job de la CI
`Avisos Maven (GitHub Advisory DB)` (con `GITHUB_TOKEN`), `make
deps-check-maven` (Maven si lo hay; si no, la lista `dependencies.txt` que
`deps-cache.yml` publica ahora en el paquete offline; si el paquete está
desfasado respecto al pom, se omite con aviso en vez de juzgar jars que el pom
ya no declara). ADR 0022.

### S-03 · ALTO · Spring Boot 3.5 fuera de soporte OSS

**Problema.** 3.5.16 es el último parche de la línea (soporte OSS cerrado en
junio de 2026). Spring Framework 6.2.19 tiene dos avisos críticos que solo se
corrigen en 7.0.9: CVE-2026-47890 (corrupción de flujo SSE **al renderizar
fragmentos de vista**) y CVE-2026-47884 (**XsltView** con un mapeo `/**` sin
nombre de vista → SSRF/RCE).

**Evaluación.** Ninguno aplica: la API no renderiza vistas. 39
`@RestController`, cero `@Controller`, `ViewResolver`, `ModelAndView`,
`XsltView`, `FragmentsRendering` ni motor de plantillas (grep en
`src/main/java`); el SSE propio es `SseEmitter` con JSON. Se aceptan en
`.deps-audit.json` con ese motivo y revisión el 2027-03-31.

**Salida.** Spring Boot 4.x (4.0.8 / 4.1.1 a fecha de hoy): Spring Framework
7, Spring Security 7, Hibernate 7, Jackson 3, Servlet 6.1, JSpecify. Es un
salto mayor con migración propia (BACKLOG B-38, ALTO): se planifica como las
de Angular (ADR 0017), en una ronda dedicada con la suite como red, no se
mezcla con esta.

### S-04 · MEDIO · SPA sin Content-Security-Policy

**Problema.** nginx enviaba `nosniff`, `X-Frame-Options` y `Referrer-Policy`,
pero ninguna CSP: un XSS que esquivara el saneado de Angular podría cargar
scripts de cualquier origen y exfiltrar la sesión (`sessionStorage`).

**Corrección.** `deploy/nginx/default.conf.template`: `default-src 'self';
script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:
blob:; font-src 'self' data:; connect-src 'self'; manifest-src 'self';
worker-src 'self'; frame-src 'none'; object-src 'none'; base-uri 'self';
form-action 'self'; frame-ancestors 'none'` (+ `Permissions-Policy`), también
en `index.html` y `sw.js` (nginx no hereda `add_header` donde se redefine).
`style-src 'unsafe-inline'` es obligado con Angular (inyecta los estilos de
componente en `<style>`); `script-src 'self'` exige que el build no inyecte
scripts en línea, y lo hacía: el inlining de CSS crítico (Beasties) añade un
`<script>` para cambiar `media` de la hoja. Se apaga `inlineCritical` en
`angular.json` (la hoja se enlaza normal; 551,6 kB iniciales igual que
antes) y se comprueba en `dist/web/browser/index.html` que solo quedan los dos
`<script src>` con hash.

**Límites.** No hay nginx en este entorno; la plantilla usa `set` +
`add_header … $var always`, directivas estándar. Si alguna vez la SPA carga
algo externo (fuentes, imágenes de recursos), se añade su origen a la CSP: la
consola del navegador lo dice con la directiva exacta.

### S-05 · MEDIO · Web Push como SSRF ciega

**Problema.** `PushSubscriptionService.validateEndpoint` exigía HTTPS, puerto
443 y sin `userinfo`, pero admitía `https://10.0.0.5/…` o
`https://db.internal/…`. La API hace un POST a esa dirección en cada aviso
(cuerpo cifrado, sin seguir redirecciones, 5 s de tiempo límite): sondeo de
la red interna con la palabra del miembro.

**Corrección.** `isPublicHostName`: se rechazan literales IPv4/IPv6,
nombres sin punto, `localhost`, `*.localhost`, `*.local`, `*.internal`,
`*.arpa`. Los servicios push reales (Google, Mozilla, Apple, Microsoft) son
nombres públicos. Prueba `rejectsEndpointsInsideTheDeployment` en
`WebPushFlowTest` (7 rechazos, 1 alta válida).

### Observaciones BAJO (sin cambio)

- **S-06 · Fecha de nacimiento completa en el perfil público.** Es opcional,
  la etiqueta de Ajustes dice «pública» y el servicio la usa para la edad y
  los cumpleaños. Minimización posible: exponer solo día/mes y edad a terceros
  (la fecha completa es un dato de identidad). **Corregido en v2.122.0 (ADR
  0033)**: la fecha completa solo la ve su dueño; terceros y el widget reciben
  día-mes ISO, edad calculada en el servidor y «hoy», y solo mientras
  `show_birthday` (V54) esté encendido.
- **S-07 · Miembros suspendidos siguen leyendo.** `SanctionWriteInterceptor`
  bloquea las escrituras y deja las lecturas (incluidas conversaciones
  privadas). Es una decisión de producto (la suspensión no borra el acceso al
  propio historial); se deja constancia por si se quiere endurecer.
- **S-08 · HSTS fiado de `X-Forwarded-Proto`.** `SecurityHeadersFilter` envía
  HSTS si la cabecera dice `https`, sin contar saltos de confianza. El único
  efecto de un valor falso es enviar HSTS sobre HTTP, que los navegadores
  ignoran. Inocuo.
- **S-09 · Secreto JWT de desarrollo en `application.yml`.** Solo vale sin
  perfil `prod`; `prod` exige `SERENITY_JWT_SECRET` o no arranca, y la imagen
  y compose fijan `prod`. Riesgo únicamente si alguien ejecuta el jar «a
  pelo» en un servidor sin perfil; `deploy/README.md` y la imagen fijan `prod`.

## Verificación de esta ronda

- `tools/deps-audit`: 47 pruebas (12 nuevas: coordenadas, rangos, lotes,
  ecosistemas, orden `check-maven` con respuesta fija). Consulta real a la
  API: lista 3.5.4 → 73 avisos (36 bloqueantes); lista objetivo → 2 avisos,
  los dos aceptados, política cumplida.
- API: `WebPushFlowTest` 4/4 (suite completa en la puerta local).
- Web: build de producción sin avisos, `index.html` sin scripts en línea.
- Puertas: `make check` completa (ver CHANGELOG 2.106.0).

## Segunda ronda — 2026-10-14 (v2.119.0): credenciales y perímetro

Con las dependencias al día y la CSP en su sitio, la segunda pasada miró lo
que la primera dio por bueno: cómo se guardan las contraseñas, qué se acepta
como contraseña, qué cabeceras faltan, qué puede hacer una sola dirección
contra el borde y con qué privilegios corren los contenedores. Método: lectura
de `AuthService`, `PasswordPolicy`, `SecurityConfig`, `SecurityHeadersFilter`,
`deploy/` entero, y una batería de peticiones reales contra la API local.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-10 | ALTO | BCrypt con el coste por defecto de Spring (10). A 10, una tarjeta gráfica de consumo prueba decenas de miles de candidatos por segundo contra una tabla filtrada; el OWASP Password Storage Cheat Sheet recomienda ≥ 10 y el proyecto puede permitirse 12 (≈ 250 ms por verificación en el servidor, cuatro veces más caro para el atacante). | corregido: `serenity.security.password-cost` (12 por defecto, 4 en pruebas, rango 4..31 validado al arrancar); los hashes antiguos se recalculan en el siguiente inicio de sesión de su dueño (`upgradeEncoding`); el hash señuelo de la mitigación de tiempos lleva el mismo coste, para que una cuenta inexistente tarde lo mismo que una real |
| S-11 | ALTO | La regla de forma (10–72, letra, mayúscula y dígito) dejaba pasar `Password123`, `Qwerty2024!`, `Welcome2026`: la contraseña de la mayoría de las intrusiones por relleno de credenciales. | corregido: lista de 13 304 contraseñas comunes (`passwords/common.txt`, unión de dos listas públicas de SecLists, MIT, ≥ 5 caracteres) consultada en registro, cambio y restablecimiento; se compara también la raíz sin dígitos ni símbolos por delante o detrás (`Password2026!` es `password`); mensaje propio (`TOO_COMMON`) traducido; la regla de identidad sigue teniendo prioridad |
| S-12 | MEDIO | Las respuestas de la API y de nginx no llevaban `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy` ni `X-Permitted-Cross-Domain-Policies`, y `Permissions-Policy` solo apagaba cámara, micrófono y geolocalización. | corregido en `SecurityHeadersFilter` (prueba `everyAnswerCarriesTheHardeningHeaders`) y en `deploy/nginx/security-headers.conf`, un único fichero incluido en el `server` y en cada `location` con `add_header` propio (nginx descarta las cabeceras heredadas al declarar una nueva) |
| S-13 | MEDIO | nginx anunciaba su versión (`Server: nginx/1.28.x`) y no limitaba peticiones: el guardián de inicios de sesión de la API es por cuenta y por dirección, pero un único origen podía saturar la API con lecturas públicas o enumerar nombres a la velocidad de la red. | corregido: `server_tokens off`; `limit_req` por dirección (`serenity_api` 30 r/s, ráfaga 60; `serenity_auth` 20 r/min, ráfaga 10, para `login`, `login/verify`, `register`, `change-password`, `logout-sessions` y `2fa/*`), respuesta 429; `/api/auth/me` y `username-available` quedan en la zona general para no castigar la navegación normal |
| S-14 | MEDIO | Los contenedores corrían con las capacidades por defecto de Docker y sistema de ficheros escribible: una ejecución remota de código tendría dónde dejar binarios y con qué escalar. | corregido en `deploy/compose.yml` (y la variante PostgreSQL): `no-new-privileges`, `cap_drop: ALL`, API con `read_only: true` + `tmpfs /tmp`; la web solo recupera `CHOWN SETGID SETUID NET_BIND_SERVICE`, las cuatro que la imagen oficial necesita para arrancar y bajar a `nginx` |
| S-15 | BAJO | Sin `security.txt` (RFC 9116): quien encontrara un fallo no tenía un canal declarado. | corregido: `/.well-known/security.txt` servido por la SPA (y por nginx con `Cache-Control` corto), con `Contact`, `Policy` (`.github/SECURITY.md`), `Preferred-Languages` y `Expires` 2027-10-14 |
| S-16 | BAJO | Las cuentas anteriores a S-11 pueden seguir usando una contraseña de la lista o con su propio nombre dentro, y nada se lo dice: la regla se aplica al establecer la contraseña, no al usarla. | corregido en v2.121.0: tras una entrada correcta, `PasswordPolicy.advice` evalúa la contraseña en el único momento en que está en claro y la respuesta de `login` / `login/verify` lleva `passwordAdvice` (`common` \| `identity` \| nulo); la SPA lo muestra una vez por sesión como aviso amable con enlace a Ajustes y botón «Ahora no». No bloquea, no se guarda, no se registra ni se audita; con TOTP el consejo viaja dentro del desafío y solo sale con la sesión (`LoginHardeningTest`) |

Verificación: `PasswordPolicyTest` (12, dos nuevas), `LoginHardeningTest`
(`theDecoyHashCarriesTheConfiguredCost`,
`aHashMadeWithALowerCostIsReplacedOnTheNextSignIn`),
`SecurityHeadersFilterTest` (6, aserciones nuevas en `everyAnswerCarriesTheHardeningHeaders`); suite completa 525/525; `make i18n-check`
con la clave nueva en los dos diccionarios; el build de producción emite
`.well-known/security.txt`.

**Límites de esta ronda.** El entorno de trabajo no tiene nginx ni Docker:
`default.conf.template`, los dos `snippets` y los cambios de `compose.yml`
están revisados a mano contra la documentación de nginx 1.28 y de Compose,
pero no ejecutados. Antes de desplegar: `docker compose config` y
`nginx -t` dentro de la imagen (`deploy/README.md` lo explica, con la vuelta
atrás de `read_only` si alguna ruta de escritura se nos ha pasado).

## Tercera pasada (2026-10-17, v2.123.0): privacidad de lo que se guarda y de lo que se enseña

Cerrada S-06, la tercera pasada recorrió lo que la API enseña de un miembro a
quien no es él (`MemberCardDto`, `MemberProfileDto`, seguidores, muro, widget
de conectados, búsqueda, exportación) y, por primera vez, **lo que la base de
datos conserva aunque nadie lo lea**: las tablas sombra `_aud` de Envers (ADR
0006), la baja de cuenta (`AccountErasureService`, `PersonalDataEraser`) y las
avatares subidos. Método: lectura de los DTO y de cada `@Audited`, consultas
reales a H2 tras una sesión de pruebas, y la baja completa de una cuenta de
prueba mirando después qué quedaba en cada tabla.

Lo que salió bien: la tarjeta ya oculta sanciones y presencia a quien no debe;
los avatares se recodifican a JPEG (sin EXIF, sin GPS); el perfil no filtra
hilos en revisión ni mensajes en cuarentena; `login` responde igual exista o
no la cuenta, con hash señuelo; la baja borra diario de ánimo, suscripciones,
direcciones de acceso y sus tablas `_aud`; `PushSubscription` ya excluía del
historial su `endpoint` y sus claves.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-17 | ALTO | `users_aud` guardaba, en **cada revisión** de la fila de miembro, una copia de `password_hash`, `totp_secret`, `email`, `last_ip`, `birth_date`, `bio`, `location`, `gender`, `signature` y `last_section`. Consecuencias: cambiar la contraseña o desactivar el segundo factor no retiraba el hash ni el secreto anteriores; la baja de cuenta anulaba la fila viva pero las revisiones seguían con todo; la retención de 90 días de IPs (`LoginIpMaintenance`) no alcanzaba a las copias; y una tabla que nada lee (`RecordAuditRepository.history` solo consulta `rev`, `revtype`, fecha y actor) era el sitio con más datos personales del esquema. | corregido (ADR 0034): los diez campos pasan a `@NotAudited` en `ForumUser`; **V55** elimina las diez columnas de `users_aud` con lo que guardaran (decisión del propietario, 2026-10-17); la cronología quién/cuándo, el usuario, el rol y las sanciones se conservan. Envers ya no abre revisión cuando solo cambian esos campos (un inicio de sesión ya no deja fila). `UserRevisionPrivacyFlowTest` (2) y `make postgres-migrate` contra PostgreSQL real; el lector de `schema-map` aprende `DROP COLUMN` |
| S-18 | MEDIO | `POST /api/auth/register` responde 409 «Ese correo electrónico ya está registrado»: confirma a quien pregunte que una dirección tiene cuenta en un foro de salud mental. El guardián (10 altas/hora por dirección) y `limit_req` de nginx (20/min) frenan el barrido masivo, no la consulta puntual. | **corregido en 2.124.0** (B-53, ADR 0035): con remitente configurado el alta responde `202 {emailVerificationPending}` **idéntico** exista o no la dirección y es el buzón quien distingue (enlace de activación de 48 h o aviso «ya tienes una cuenta, usuario X»); la cuenta no entra hasta `POST /auth/verify-email`; entrar con la contraseña correcta y el correo sin confirmar da `403 email-unverified` y reenvía el enlace (3/h); el relé caído deshace el alta (`503`); las altas sin confirmar en 7 días se eliminan físicamente y liberan nombre e invitación. **V56** (`users.email_verified_at`, rellenado para las cuentas existentes). Sin remitente el flujo no cambia (el 409 sigue, mitigado por los límites). `EmailVerificationFlowTest` (5) |

## Cuarta pasada (2026-10-18, v2.125.0): lo que viaja en los correos y en los registros

Recién cerrada S-18, la cuarta pasada revisó la pieza que la cierra —los enlaces
firmados que el foro envía por correo (`MailTokenService`: activación, confirmación
y baja del resumen)— y el camino que recorren: el buzón, la barra de direcciones, el
`Referer` de la llamada a la API y el registro de acceso de nginx. Método: lectura de
`MailTokenService`, `EmailVerificationService`, `AuthService.register`, del componente
`EmailLinkComponent` y de `deploy/nginx/*`; prueba manual de reutilizar un enlace ya
usado; comparación del coste de las dos ramas del alta uniforme.

Lo que salió bien: los tokens son HMAC-SHA256 con clave derivada del secreto JWT,
llevan propósito y caducidad dentro de lo firmado, la comparación es de tiempo
constante y un token del resumen no vale para activar una cuenta; la API no escribe
cadenas de consulta ni `Referer` en ningún registro; `Referrer-Policy` ya era
`strict-origin-when-cross-origin`.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-19 | MEDIO | El enlace de activación seguía abriendo sesión durante sus 48 horas **después** de activar la cuenta: `verify-email` era idempotente y devolvía un token nuevo cada vez. Un enlace en una URL es una contraseña escrita en el historial del navegador, en el `Referer` de la llamada a la API y en el `access.log` de nginx (formato `main`: `$request` completo y `$http_referer`), legible por quien lea los logs y fuera del alcance de cualquier borrado de datos; lo mismo valía, con menos consecuencia, para los enlaces del resumen y para `?q=` de la búsqueda. | corregido en 2.125.0: el enlace funciona **una vez** (una cuenta ya activa responde `400 «ya está activada: entra con tu contraseña»`); la SPA retira el token de la barra de direcciones (`replaceState`) en cuanto lo envía; nginx escribe el registro con el formato propio `serenity` (método, `$uri` sin parámetros, protocolo, estado, bytes, agente; sin `Referer`); `verify-email` pasa a la zona estrecha `serenity_auth`. `EmailVerificationFlowTest`, spec de `email-link` |
| S-20 | BAJO | En la rama uniforme del alta (ADR 0035) solo la cuenta nueva pagaba el BCrypt de la contraseña (coste 12, ~250 ms): un `202` sensiblemente más rápido decía lo mismo que el `409` retirado. | corregido en 2.125.0: con verificación activa el hash se calcula antes de consultar la dirección y las dos ramas envían un correo; sin verificación el `409` es explícito y el hash solo se calcula para la cuenta que se crea |
| S-21 | BAJO | El aviso «ya tienes una cuenta (usuario X), entra con tu contraseña» se enviaba igual cuando la dirección pertenecía a una cuenta **eliminada** (la lápida de ADR 0018 conserva el correo) o a un alta **pendiente**: en el primer caso daba un usuario que ya no responde; en el segundo, una contraseña que aún no abre nada. | corregido en 2.125.0: a un alta pendiente se le reenvía el enlace de activación (dentro del presupuesto de 3/h); a una cuenta eliminada se le dice que la dirección estuvo vinculada a una cuenta ya eliminada y cómo volver, sin nombre de usuario |

## Quinta pasada (2026-10-19, v2.126.1): lo que se ve de un alta sin confirmar

Al cerrar el restablecimiento por correo (ADR 0036) se repasó qué superficies públicas
tocan una cuenta en el estado intermedio que ADR 0035 introdujo: registrada, con
contraseña y fecha de nacimiento, pero sin abrir su enlace. Método: inventario de las
consultas de `UserRepository` que filtran `deletedAt is null` y de sus llamadores
(`UserService`, `StatsService`, `BirthdayService`, `SearchService`).

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-22 | BAJO | Un alta pendiente aparecía en el directorio y en la búsqueda de miembros, contaba en el total y podía ser el «último miembro» del widget, salía en el widget de cumpleaños si su fecha caía en la ventana y tenía perfil público (`/members/{username}` → 200 con fecha de alta). Desde fuera se podía confirmar que alguien había pedido ese nombre, y con qué cumpleaños, durante los 7 días de la purga. | corregido en 2.126.1: las consultas públicas exigen `emailVerifiedAt`; el perfil responde `404` hasta activar; la posición en la clasificación tampoco cuenta pendientes. `username-available` sigue diciendo que el nombre está ocupado: es la reserva del nombre, no un dato de la persona (aceptado) |

## Sexta pasada (2026-10-19, v2.130.0): lo que un cliente puede gastar y hasta dónde llega una cuenta corriente

Con producción cerca, la sexta pasada cambió de pregunta: no «qué se ve» sino
**«qué puede costar»** (memoria, conexiones, CPU) a quien llega sin sesión o con
una sesión robada, y **qué perímetro** separa a un miembro de las consolas del
equipo. Método: peticiones reales contra la API local sin nginx delante (cuerpos
de 20 MB, consultas de 1 500 palabras, flujos SSE repetidos), lectura de
`SecurityConfig`, `LoginRateGuard`, `NotificationStreamService`, `SearchIndexQuery`
y de la lista de rutas mapeadas; cruce de los jar fijados en el `pom` con la GitHub
Advisory Database (2026-10-19: solo los dos avisos ya aceptados de Spring Framework
6.2; Tomcat 10.1.61, Security 6.5.11, Jackson 2.21.7, pgjdbc 42.7.14, H2 2.3.232,
Hibernate 6.6.53, Flyway 11.7.2 sin avisos); `npm audit` solo con los avisos de
herramientas de compilación ya aceptados.

Lo que salió bien: el perfil `prod` exige el secreto JWT (≥ 32 bytes, validado al
arrancar), apaga la semilla de demostración y la consola H2 y deja CORS vacío; la
imagen fija `SPRING_PROFILES_ACTIVE=prod` y corre sin privilegios; el avatar comprueba
dimensiones antes de decodificar (sin bombas de imagen); `change-password`, baja de
cuenta y `2fa/disable` exigen prueba de posesión; cambiar o restablecer la contraseña
rota la versión del token (cierra las demás sesiones); las URL de eventos y recursos
solo admiten `http(s)://` y las escribe el equipo; las páginas de error del contenedor
no anuncian versión; el `ETag` de lecturas públicas no mezcla cuentas.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-23 | ALTO | **Sin techo al cuerpo de las peticiones JSON.** Tomcat solo acota los formularios y Spring solo las subidas multipart: un `POST /api/auth/login` de 20 MB —sin sesión— se leía entero y Jackson lo materializaba en el montículo antes de que la validación dijera «120 caracteres como máximo» (medido: 0,28 s y 20 MB por petición; en paralelo, agota la JVM). nginx lo frena a 2m en el despliegue de referencia, pero quien llegue a la API sin nginx (otro proxy, red interna, un error de compose) no tenía muro. | corregido: `RequestBodyLimitFilter`, el primero de la cadena (`Ordered.HIGHEST_PRECEDENCE`, `/api/*`): `Content-Length` por encima de 2 MiB → `413 application/problem+json` sin tocar el flujo; cuerpo troceado → se cuenta al leerlo y se corta en el mismo límite (el manejador lo traduce a 413, no a «JSON inválido»). `serenity.security.max-request-bytes` para ajustarlo. `RequestBodyLimitTest` (4) |
| S-24 | MEDIO | **Consulta de búsqueda sin tope de longitud ni de palabras.** El índice propio compila un predicado y una rama `CASE` por término (ADR 0025); una URL de 8 kB son ~900 términos y una consulta de 900 cláusulas en un endpoint público (medido: 0,23 s con el índice de demo, mucho más con un índice real). | corregido: 200 caracteres y 12 palabras como máximo (`400` con mensaje traducido; `quick` responde vacío); `maxlength` en las cuatro cajas de la SPA. `SearchFilterFlowTest` (+1) |
| S-25 | MEDIO | **Flujos SSE sin límite por cuenta.** `GET /api/notifications/stream` abría un emisor por llamada y los guardaba todos: un script con un token válido podía mantener miles de conexiones asíncronas abiertas (cada una un hueco del contenedor y una entrada en memoria) hasta que ningún otro miembro recibiera avisos. | corregido: ocho flujos por cuenta; el noveno cierra el más antiguo (`NotificationStreamService.MAX_TABS_PER_MEMBER`). `NotificationStreamCeilingTest` |
| S-26 | MEDIO | **Pruebas de credencial dentro de la sesión sin muro propio.** `change-password` (contraseña actual), `2fa/enable` y `2fa/disable` (código TOTP) no pasaban por `LoginRateGuard`: con una sesión robada se podían probar contraseñas o los 10⁶ códigos sin límite en el proceso (nginx: 20/min en `serenity_auth`, pero véase S-23). La baja de cuenta ya contaba. | corregido: las tres rutas consumen el presupuesto de login de la dirección y la cuenta (8 por 15 min); `LoginRateLimitBypassTest` (+1) |
| S-27 | MEDIO | **Sin perímetro para las consolas.** `/api/admin/**` y `/api/moderation/**` dependían de que **cada** controlador llamara a `permissionService.require(...)`: hoy lo hacen todos (56 llamadas en los controladores del equipo), pero un controlador nuevo que lo olvide sería una escalada de MEMBER a equipo sin que ninguna prueba lo dijera. Además, como la validación del cuerpo corre antes que el controlador, un miembro cualquiera obtenía con `{}` los errores de validación de 17 formularios del equipo (nombres de campos y reglas) antes del 403. | corregido: `StaffConsoleInterceptor` (registrado en `WebConfig` sobre `PublicRoutes.STAFF_PREFIXES`) rechaza con 403 **antes de enlazar argumentos** a quien no sea STAFF/ADMIN ni tenga ningún permiso delegado (`existsByUserIdAndAllowedTrue`), y deja la misma traza `permission_denied` que una negativa granular. No es una regla de rol en `SecurityConfig` a propósito: el catálogo permite delegar un permiso a un miembro que no es equipo (`SanctionAuthorityTest`), y una regla `hasAnyRole` lo rompía. `StaffPerimeterTest` recorre **todas** las rutas mapeadas bajo esos prefijos (de `RequestMappingHandlerMapping`, así cubre las futuras) y exige 401 sin sesión y 403 —no 400— a un miembro, método a método. Los permisos granulares siguen dentro |

Verificación: suite H2 completa (551), checkstyle, `make i18n-check` (cuatro claves
nuevas), typecheck, lint y build de la SPA; en vivo tras reiniciar: `curl` con 20 MB →
`413` inmediato, el mismo cuerpo troceado (`Transfer-Encoding: chunked`) → `413`, una
consulta de 900 palabras → `400`.

**Límites de esta pasada.** La prueba del límite SSE es unitaria (un emisor sin
respuesta real no dispara sus callbacks); la liberación del hueco al cerrar la pestaña
la cubre el flujo en vivo. El techo de 2 MiB vale para hoy (el cuerpo legítimo más
largo son 12 000 caracteres); si algún día entra una subida mayor, es un ajuste de
configuración, no de código.

## Séptima, octava y novena pasadas (2026-10-19, v2.131.0 → v2.132.0): la cuenta y quien la tiene

Tres pasadas cortas, una por ronda, con la misma pregunta: **si alguien se hace con la
contraseña o la sesión de un miembro, ¿qué puede hacer sin que la dueña lo note y qué
camino de vuelta le queda a ella?** Método: lectura de `AuthService`,
`PasswordResetService`, `AccountDeletionService`, `MemberExportService`,
`NotificationService`, `PushSubscriptionService` y de las consolas de la SPA; pruebas en
vivo con cuentas STAFF y de miembro contra la API local.

Lo que salió bien: la exportación de datos tiene techo (3 al día por cuenta, 5 000 filas
por sección), `Cache-Control: no-store` y deja rastro `data_exported`; la baja exige
contraseña (y TOTP cuando lo hay), consume el presupuesto de login, da 14 días de
reflexión y las cuentas del equipo no pueden irse solas; los endpoints push solo
aceptan `https://` hacia nombres públicos (sin SSRF hacia la red interna); marcar o
descartar una notificación comprueba que sea del destinatario; toda acción irreversible
de las consolas pide confirmación; bajo `/api/moderation/**` y `/api/admin/**` las
respuestas a un STAFF son nominales (404 por id ajeno, 403 al tocar al equipo o rutas de
ADMIN, 400 con el campo) y sin filtraciones.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-28 | ALTO | **Perder el autenticador era perder la cuenta.** No había ruta de recuperación del segundo factor ni canal de contacto para quien no puede entrar (séptima pasada). | corregido en v2.131.0 (B-62, ADR 0037): restablecimiento por ADMIN con comprobación fuera de banda, sesiones fuera, tres rastros; `contactEmail` público; tarjeta de ayuda |
| S-29 | MEDIO | **Las consolas callaban el motivo.** 51 manejadores de error de moderación y administración mostraban «No se pudo…» aunque la API explicara la negativa; quien modera actuaba a ciegas (octava pasada, UX con efecto operativo). | corregido en v2.131.1 (U-14, B-63) |
| S-30 | MEDIO | **Cambios críticos de la cuenta sin aviso a la dueña.** Cambiar la contraseña, activar o desactivar el segundo factor y pedir la baja quedaban solo en la pista de auditoría (que se lee después). Con una contraseña pescada, un tercero cambiaba la contraseña o activaba un TOTP suyo y la dueña lo descubría al quedarse fuera; con el buzón todavía suyo, un aviso inmediato le deja el restablecimiento por correo (ADR 0036) antes de que el otro consolide nada. El restablecimiento administrativo del 2FA (v2.131.0) ya avisaba; estos cuatro no. | corregido: `AccountSecurityMailer` envía un correo (cuando hay remitente y buzón) en los cuatro casos, con la fecha de baja cuando toca y la misma coletilla «si no has pedido este cambio, cambia tu contraseña ahora mismo y avisa al equipo»; un relé que rechaza no deshace el cambio; un intento fallido no envía nada (recibo, no oráculo). `AccountSecurityMailTest` (2) |
| — | BAJO | `POST /api/notifications/{id}/read` y `DELETE` responden 403 a un id ajeno y 404 a uno inexistente: permite saber que un id existe, no de quién es ni qué dice. Ids secuenciales sin contenido asociado. | aceptado; se documenta |

Verificación: `AccountSecurityMailTest`, `SelfServiceDeletionFlowTest` y
`SecondFactorRecoveryTest` juntas (8), suite H2 completa, checkstyle, `make i18n-check`
(siete claves nuevas de servidor), gates de la SPA sin cambios de código.

**Límites.** Sin remitente configurado (`serenity.mail.host`) no hay aviso: el
despliegue de referencia lo trae y el README lo pide; la pista de auditoría y la
notificación de la campana no sustituyen al correo porque quien robó la sesión las ve
antes que la dueña.

## Décima pasada (2026-10-19, v2.133.0): lo que «ignorar» promete y lo que hacía

Foco acordado: conversaciones privadas y bloqueo. Método: lectura de
`ConversationService`, `IgnoreService`, `SettingsService.accepts`,
`NotificationService.notify`, `ProfilePostService`; prueba en vivo con dos cuentas de
demostración (A ignora a B; B intenta escribir a A).

Lo que salió bien: solo participantes leen o escriben en una conversación (404 para el
resto); cinco destinatarios como máximo y 5 000 caracteres por mensaje; silenciados y
aislados no escriben; quien abandona no vuelve a escribir; las políticas «nadie» /
«a quien sigo» de mensajes y muro se aplican en el servidor; el presupuesto
`messages-per-hour` cubre crear y responder.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-31 | ALTO | **«Ignorar» solo ocultaba mensajes.** El README y Ajustes prometían «no puede interactuar contigo», pero la relación solo filtraba mensajes en hilos y un indicador del perfil: el miembro ignorado podía abrir conversaciones privadas con quien le ignoraba (comprobado en vivo: `201` y campana con aviso), seguir respondiendo en las abiertas, publicar en su muro (salvo política «nadie») y hacerle sonar la campana con menciones, me gusta y respuestas. En una comunidad de apoyo, ignorar es la primera herramienta contra el acoso y no cumplía. | corregido: `SettingsService.accepts` responde «no acepta» cuando quien recibe ignora a quien escribe (conversaciones nuevas y muro, con el mismo mensaje que la política de privacidad, así el ignorado no aprende nada nuevo); `ConversationService.reply` rechaza con 403 cuando alguna persona que sigue en la conversación ignora al autor; `NotificationService.notify` descarta todo aviso cuyo actor esté ignorado por el destinatario. Dejar de ignorar reabre todo. Ajustes y el perfil dicen ahora lo que hace. `IgnoreReachFlowTest` |

Verificación: `IgnoreReachFlowTest`, `IgnoreFlowTest`, `IgnoreAuthorityFlowTest`,
`ConversationFlowTest`; suite H2 completa; checkstyle; `make i18n-check` (una clave de
servidor, dos de la SPA).

**Límites.** Las conversaciones anteriores siguen en la bandeja de quien ignora (es
historial propio; puede abandonarlas). El 403 al responder en una conversación abierta
sí es distinguible de un ajuste de privacidad; se aceptó frente a la alternativa de
guardar el mensaje y ocultarlo (engañar al autor sobre si fue entregado).

## Undécima pasada (2026-10-19, v2.133.1): denuncias y apelaciones desde el lado del miembro

Foco: qué ve quien denuncia, qué ve quien es denunciado, qué puede hacer una cuenta
corriente con un identificador numérico. Método: lectura de `ModerationService.create`,
`AppealService`, `ReportDto`, `PostVisibility`; prueba en vivo con una cuenta recién
registrada (primer mensaje retenido por la cuarentena) y otra cuenta corriente.

Lo que salió bien: una denuncia por contenido exige exactamente un objetivo, 400 caracteres
de motivo, presupuesto `reports-per-hour`, no se denuncia al equipo ni a una misma, y una
segunda denuncia abierta sobre lo mismo es 409; la cola y las apelaciones son solo del
equipo (perímetro S-27 + permiso granular); una apelación por sanción, solo del propio
sancionado, la resuelve quien la tiene asignada o un ADMIN; quien denuncia no recibe el
nombre de quien revisa salvo por la respuesta de creación (vacío hasta que se resuelve).

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-32 | ALTO | **Leer contenido retenido denunciándolo.** `POST /reports` devolvía la denuncia con un extracto de 320 caracteres del mensaje, su autor y el título del hilo —útil para la cola— pero no aplicaba la regla de visibilidad de los mensajes: con el id numérico (secuencial) de un mensaje **en cuarentena** o de un hilo **retirado por el equipo**, cualquier miembro leía lo que la página del hilo le negaba con 404 (comprobado en vivo: hilo → 404, denuncia → 201 con el texto). Los primeros mensajes de quien acaba de llegar —los que la cuarentena retiene— son precisamente los más delicados de una comunidad de apoyo. Además dejaba una denuncia espuria en la cola. `POST /posts/{id}/react` tampoco la aplicaba (puntos y aviso al autor por un mensaje que no existe para quien reacciona). | corregido: `PostVisibility.require` (la misma regla que hilo, reactores y agradecimientos) se aplica antes de crear la denuncia y antes de reaccionar: 404 idéntico al de la página, sin fila en la cola. `ReportVisibilityFlowTest` (2) |
| — | BAJO | `POST /moderation/appeals/{id}/assign` admitía reasignar una apelación ya resuelta (solo ruido en el registro). | corregido: 400 «ya fue resuelta» |

Verificación: `ReportVisibilityFlowTest`, `NewcomerQuarantineFlowTest`; suite H2 completa;
checkstyle; gates habituales. En vivo tras reiniciar: la misma denuncia que antes daba
`201` con el extracto da `404` y la cola no crece.

**Límites.** Las publicaciones del muro no tienen estado retenido (la cuarentena es de
hilos); si algún día lo tuvieran, la denuncia del muro debe aplicar la misma regla.

## Duodécima pasada (2026-10-19, v2.134.0): lo que encadena la moderación en línea

Foco: la ronda añade acciones por lote en la SPA (hilo y tablón) y un desglose en
`pending-count`. Pregunta: ¿abre eso alguna puerta que la acción individual no abría?
Método: lectura de `ThreadController` (`moderate`, `move`, `rename`, `DELETE`, `restore`),
`ThreadAdminService` (`requireStaff` en cada uno), `PostController.delete` →
`PostService.delete` (`requireAuthorOrStaff`), `ModerationController` `/posts/{id}/spam`
(`PermissionCatalog.POSTS`) y `/moderation/pending-count` (`PermissionCatalog.AUDIT`).

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos nuevos. La barra no crea endpoints: cada elemento del lote es la misma llamada individual con la misma autorización y la misma entrada de registro; la interfaz solo se renderiza para el equipo, pero el servidor no depende de ello. El desglose de `pending-count` son tres cifras sin identificadores, bajo el mismo permiso que el panel. | — |

Residuos conocidos que siguen en cola (sin cambio): la publicación de muro de una cuenta
sancionada o eliminada, la visibilidad y retención de las señales de bienestar, el
comentario de muro sobre el mensaje de quien ignora (`ProfilePostService.comment`).

## Decimotercera pasada (2026-10-19, v2.135.0): a quién se le puede escribir en el muro

Foco: el residuo «muro de una cuenta sancionada o eliminada» de la pasada anterior.
Método: lectura de `ProfilePostService` (`list`, `write`, `comment`), de los seis puntos
de entrada que resuelven un nombre de miembro (`UserService.requireUser`,
`UserRepository.findByUsername` y sus 68 llamadores) y del ciclo de vida de un alta
pendiente (ADR 0035: `EmailVerificationService`, `EmailVerificationMaintenance.purgeStale`,
`PersonalDataEraser.eraseAllOf`), más el inventario de las 50 claves foráneas que apuntan a
`users`. Resultado: la cuenta **eliminada** ya estaba bien (`findByUsername` filtra
`deletedAt is null`: muro, seguimiento, conversación y sanciones responden 404) y la
**sancionada** también (quien está suspendido no escribe —`WriteAccess.requireWritable`— y
su muro sigue siendo legible, que es lo que la comunidad espera de una suspensión
temporal). El hueco estaba en el tercer estado, el que S-22 cerró solo de cara al público.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-33 | MEDIO | **Un alta sin confirmar aceptaba muro, seguimiento, conversación, «ignorar» y sanciones.** S-22 ocultó la cuenta pendiente del directorio, la búsqueda, el total y el perfil, pero `findByUsername` seguía devolviéndola: `POST /members/{u}/wall`, `/follow`, `/conversations`, `/ignore`, `/moderation/users/{u}/ban` y el resto de llamadores la trataban como miembro. Dos consecuencias. (1) Integridad y disponibilidad: `purgeStale` borraba físicamente las altas caducadas **en una sola transacción**; una fila de `profile_posts` o `conversation_participants` colgando de una de ellas (claves foráneas sin `ON DELETE`) hacía fallar la transacción entera, de modo que **una publicación en el muro de un alta pendiente congelaba la limpieza de todas las altas pendientes para siempre** —nombres e invitaciones nunca liberados, correos de quien nunca entró retenidos sin plazo (minimización)—, y bastaba conocer el nombre (`username-available` lo confirma). (2) Coherencia: notificaciones y mensajes dirigidos a quien aún no es nadie; el nombre reservado se podía «cargar» de contenido antes de que su dueño abriera el enlace. | corregido: `UserRepository.findByUsername` exige ahora `emailVerifiedAt is not null` —la misma regla que el directorio— y solo el flujo de verificación (activar, reenviar) la ve a través de `findPendingByUsername`; con ello los 68 llamadores responden 404 a un alta pendiente sin tocarlos uno a uno, igual que a una cuenta eliminada. Y `purgeStale` va cuenta por cuenta en transacciones propias (`REQUIRES_NEW`): una referencia huérfana se registra y se salta, las demás se liberan. `EmailVerificationFlowTest` (+2: muro/seguir/conversación/sanción → 404 sin fila; una referencia extraviada no congela el barrido) |

Residuos que siguen en cola: la visibilidad y retención de las señales de bienestar, el
comentario de muro sobre el mensaje de quien ignora (`ProfilePostService.comment`).

## Decimocuarta pasada (2026-10-19, v2.136.0): quién lee las señales de bienestar y la última puerta de «ignorar»

Foco: los dos residuos que quedaban. Método: lectura de `SafetyController` y
`SafetySignalService` (apertura, aviso al equipo, cola, historial por miembro, revisión,
retención `purgeReviewed` a 180 días, `eraseAllOf` con la cuenta), de `PermissionCatalog` y
`PermissionService` (quién puede tener cada clave), y de `ProfilePostService.comment` frente
a `SettingsService.accepts` (S-31). La retención resultó correcta: las señales revisadas se
van a los 180 días, las de una cuenta borrada se van con ella, y las abiertas esperan a una
persona —que es lo que ADR 0012 promete—. El excerpt se lee en vivo y desaparece con el
mensaje. Lo que no cuadraba era **quién** podía leerlas.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-34 | MEDIO | **Delegar las denuncias entregaba las señales de bienestar.** ADR 0012 colgó la cola de señales de `moderation.reports` para no añadir clave. Pero esa clave es delegable a cuentas MEMBER (`PermissionCatalog`, S-27): quien recibía «revisar la cola de denuncias» para ayudar con el spam leía también la cola de señales, el historial de hasta 20 señales de **cualquier** miembro (`/moderation/safety/members/{u}`) y podía cerrar revisiones. Una señal dice que alguien puede estar en riesgo: es lo más delicado que el foro sabe de una persona y pide mínimo privilegio propio. | corregido: clave nueva `moderation.safety` («Revisar las señales de apoyo»), por defecto del equipo como el resto de `moderation.*`, exigida en cola, resumen, historial y revisión; el léxico sigue bajo `admin.automod`. Quien ya era STAFF no nota el cambio; un miembro con denuncias delegadas deja de ver las señales salvo concesión explícita. De paso el catálogo llega traducido (`MessageKey` + `ServerMessages`, 9 claves de servidor). `SafetySignalFlowTest` (+1) |
| S-35 | BAJO | **Comentar bajo las palabras de quien te ignora.** S-31 cerró conversaciones, muro, respuestas y campana, pero `ProfilePostService.comment` solo miraba el aislamiento: el miembro ignorado podía comentar una publicación de quien le ignora (en su muro o en el de una tercera persona) y cualquier publicación del muro de quien le ignora. El aviso se descartaba, pero el comentario quedaba a la vista de la persona que había cerrado la puerta. | corregido: `SettingsService.turnsAway` (la misma consulta de `accepts`) se aplica al autor de la publicación y al dueño del muro, con el **mismo** 403 que el aislamiento («No puedes comentar en esta publicación.»): el ignorado no distingue cuál de las dos lo cerró. `IgnoreReachFlowTest` (+4 comprobaciones) |

Sin residuos de pasadas anteriores en cola. Siguientes candidatos: las notificaciones que
resolver/descartar una denuncia envía al denunciante (qué dicen, y si revelan al revisor),
los tickets del canal de eventos (`stream`) y el exportador de actividad.

## Decimoquinta pasada (2026-10-19, v2.136.1): quién firma los avisos del equipo y cuánto vive el canal en vivo

Foco: los tres candidatos que dejó la pasada anterior. Método: lectura de cada
`notificationService.notify(...)` (cierre de denuncias, sanciones, cambios de rol, apelaciones,
filtro de palabras), de `NotificationService` (filtro de ignorados y `toDto`), de la plantilla
de la campana en la SPA, de `StreamTickets`, `NotificationStreamService` y los cuatro puntos
que suben `tokenVersion` (`AuthService.changePassword`/`revokeSessions`,
`PasswordResetService.reset`, `SecondFactorRecoveryService.reset`), y del exportador
(`MemberExportService`, `MemberActivityExporter`). El exportador salió limpio: las denuncias
presentadas viajan sin revisor ni nota, las apelaciones sin quién resolvió y los privados solo
los escritos por el propio miembro. Los otros dos frentes no.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-36 | MEDIO | **Los avisos del equipo llevaban nombre.** Los textos de sanción, veredicto de denuncia, cierre de apelación o moderación de hilo eran anónimos a propósito, pero `NotificationDto.actorUsername` copiaba al moderador y la SPA lo imprimía («· por {nombre}») al denunciante y al sancionado: la cadena de represalia que los textos evitaban quedaba servida por el DTO. Además el filtro de ignorados de `NotificationService.notify` descartaba el aviso cuando el destinatario ignoraba al autor: una sanción o un veredicto firmados por un miembro con permisos delegados (S-27) **no llegaban** a quien ignoraba a esa persona. | corregido: `NotificationType.fromTheTeam()` (THREAD_MODERATED, SANCTION, SANCTION_LIFTED, ROLE_CHANGE, REPORT_CLOSED, APPEAL_RESOLVED, WARNING, SECURITY) sale al DTO con `actorUsername` nulo y ningún «ignorar» lo retiene; `actor_id` sigue en la fila para la auditoría. SOLUTION, APPEAL_FILED y SAFETY_SIGNAL siguen firmados porque van al equipo o al autor. `NotificationFlowTest` (+1), `WordFilterFlowTest` |
| S-37 | MEDIO | **El canal en vivo sobrevivía a la revocación.** `JwtAuthenticationFilter` compara `tokenVersion` en cada petición, pero el `SseEmitter` de `/api/notifications/stream` se abre sin tiempo límite: tras cambiar la contraseña, «cerrar las demás sesiones», usar un enlace de restablecimiento o un reinicio de 2FA por el equipo, la pestaña del dispositivo perdido seguía recibiendo los avisos (y sus extractos) de la cuenta hasta cerrarse sola. Y `POST /stream-ticket` dejaba a una cuenta acumular tickets pendientes sin techo durante 60 s. | corregido: `SessionRevoker.revokeAll` sube la versión **y** cierra todos los emisores del miembro (`NotificationStreamService.disconnect`); los cuatro puntos de revocación pasan por él. `StreamTickets` limita a 8 tickets pendientes por cuenta (cae el más antiguo). `AuthFlowTest` (canal abierto → `logout-sessions` → 0 abiertos), `NotificationStreamCeilingTest` (+1), `StreamTicketsTest` (+1) |

Residuo conocido, sin cambio: la expulsión (ban) no sube `tokenVersion` —las escrituras ya se
bloquean en `SanctionWriteInterceptor`— y por tanto tampoco cierra el canal; el expulsado sigue
leyendo lo que podría leer anónimo. Siguientes candidatos: cobertura del borrado de cuenta
(`conversation_participants`, `profile_posts`), pestañas de consola de la SPA por permiso
efectivo en lugar de por rol, el ayudante `forBan` sin uso.

## Decimosexta pasada (2026-10-19, v2.136.2): qué queda de una persona tras el borrado

Foco: cobertura del borrado de cuenta (ADR 0018), tabla por tabla contra las 55 del esquema.
Método: lectura de `AccountErasureService`, `PersonalDataEraser`, `markDeleted`, `users_aud`
(V55 ya dejó la historia sin datos personales), `UserRepository.findByUsername` (excluye
lápidas: el token muere con la fila), creación de conversaciones y muro hacia una lápida
(404 por el mismo motivo), y cada `notificationService.notify(...)` con la lápida como
destinatario. También el ayudante `AppealService.forBan`, sin ningún llamador: eliminado.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-38 | MEDIO | **La bandeja de la lápida volvía a llenarse.** `notify` no comprobaba `recipient.isDeleted()`: cada respuesta a un hilo antiguo, cada «me gusta» y, sobre todo, cada mensaje en una conversación privada ya abierta creaba una notificación para la cuenta borrada —con extracto del privado— y la empujaba por SSE a cualquier pestaña aún abierta bajo ese nombre (el borrado no cerraba el canal). Además `user_settings` (políticas de privacidad, idioma) y `user_permissions` (concesiones delegadas) sobrevivían al borrado. | corregido: `notify` descarta destinatarios borrados; `AccountErasureService` pasa por `SessionRevoker.revokeAll` (cierra el canal) y limpia `last_section`; `PersonalDataEraser` borra preferencias y permisos y los suma al rastro `personal_data_erased`. ADR 0018 (tercera ronda). `SelfServiceDeletionFlowTest` (+1) |

Comprobado y sin cambio: `conversation_participants` se queda (la otra parte sigue viendo con
quién hablaba), `member_notes`, avisos, sanciones, denuncias y apelaciones son historial de
moderación, votos/reacciones/gracias son parte de hilos ajenos (ADR 0018), el correo se
reserva para la reclamación (ADR 0018) y `users_aud` no guarda datos personales desde V55.
Siguientes candidatos: pestañas de la consola de la SPA por permiso efectivo (hoy
`staffGuard` manda a casa a un miembro con permisos delegados: defecto funcional, no de
seguridad; B-72, resuelto en 2.137.0 con ADR 0039 —la lista de permisos del DTO es cortesía
de interfaz; cada ruta sigue exigiendo su clave—), y la pasada de rigor sobre el resto de la
aplicación.

## Decimoséptima pasada (2026-10-19, v2.138.0): una clave que abría más de lo que decía

Foco: después de B-72 (la interfaz ya abre la consola por clave), releer **qué abre cada
clave** del catálogo frente a cada ruta de `/api/admin/**` y de contenido. Método: lista de
todos los `permissionService.require(...)`, `isStaff()` e `isAdmin()` fuera del catálogo
(27 ficheros), y las rutas de `/api/admin/**` controlador por controlador
(`AccessAdminController`, `RecordAuditController`, `SecondFactorRecoveryController`,
`WordFilterController`, `SearchAdminController`, `EmailDigestController`,
`SiteConfigController`, `TagController`, `ModerationController`).

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-39 | MEDIO | **`admin.permissions` («Asignar roles y permisos») era la clave genérica de administración.** Además del diálogo de permisos abría la configuración del sitio (`PUT /admin/site`, incluido `accessMode`), las invitaciones (crear, listar, retirar), el registro de seguridad con su filtro y su exportación NDJSON (`/admin/audit*`), la reconstrucción del índice y el envío manual del resumen. Y ni siquiera asignaba roles (eso es `isAdmin()` en `UserAdminService`). Quien la recibía para ayudar con las concesiones leía el rastro de seguridad entero y podía cerrar el foro. | corregido: dos claves nuevas, `admin.site` («Configurar el sitio, invitaciones, índice y resumen») y `admin.audit` («Consultar el registro de seguridad»), sin titular por defecto fuera de ADMIN como el resto de `admin.*`; `admin.permissions` pasa a llamarse «Delegar permisos a otros miembros» y solo abre eso (su javadoc deja escrito que es la clave más poderosa: quien concede puede concederse). Los ADMIN no notan nada; un no-ADMIN con `admin.permissions` concedido pierde sitio/invitaciones/rastro salvo concesión explícita (comportamiento buscado, anotado en CHANGELOG). `AccessFlowTest` (+1), `SanctionAuthorityTest` (11 claves) |
| S-40 | BAJO | **Revocar `moderation.posts` a un STAFF no le quita la autoridad sobre el contenido.** La clave guarda solo fijar y marcar spam; editar o retirar mensajes ajenos, cerrar o mover hilos y marcar soluciones siguen siendo «autor o equipo» por rol (`PostService.requireAuthorOrStaff`, `ThreadService`, `ThreadAdminService.requireStaff`, `PostModerationService.requireOwnership`). Es más estricto que la clave —ningún miembro delegado gana autoridad de contenido—, así que no hay exposición; solo una sobrescritura `allowed=false` que no hace todo lo que parece. | sin cambio de código: el modelo de contenido es de rol a propósito (ADR 0039 §3, «Eliminar mensaje» sigue siendo de equipo). Acción operativa cuando se quiera retirar esa autoridad: cambiar el rol a MEMBER (`PUT /moderation/users/{u}/role`), que sí la quita entera. Rediseñarlo exigiría tocar cuatro servicios en el límite de parámetros; queda en BACKLOG como B-74 sin prioridad. **Resuelto en 2.141.0** (B-74, ADR 0040): `ContentAuthority` decide por la clave y audita las negativas; `ContentAuthorityTest` |

Comprobado y sin cambio: `RecordAuditService` (historial de filas) y `SecondFactorRecoveryService`
(reinicio de 2FA) son solo ADMIN por rol; el cambio de rol y el borrado de cuentas, también;
`/admin/tags/**` es de equipo por rol; `PermissionService.applyOverrides` no permite claves fuera
del catálogo y deja rastro `PERMISSION_CHANGE`. Detalle conocido: para un miembro **con alguna
clave** el interceptor del perímetro le deja pasar y una ruta con cuerpo inválido responde 400
antes del 403 de la clave concreta (`PUT /admin/site` con `{}`); revela nombres de campo del
formulario, nada más.

## Decimoctava pasada (2026-10-19, v2.139.0): la ronda de interfaz, mirada desde la seguridad

Foco: la ronda B-75 toca la SPA (modales, barra inferior, listados) y añade un dato nuevo a
la API (`ThreadListItemDto.excerpt`). Método: inventario de los sumideros de HTML de la SPA
(`[innerHTML]`, `bypassSecurityTrust*`, `target="_blank"`) y lectura del camino del dato
nuevo desde la consulta hasta la plantilla.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-41 | — | **Sin hallazgo.** Los 13 `[innerHTML]` de la SPA pasan por `renderRichText`/`highlightTerms`, que escapan primero y solo después marcan (`shared/rich-text.ts`); no hay `bypassSecurityTrust*` ni `_blank` sin `rel`. La vista previa nueva se interpola como texto (`{{ thread.excerpt }}`), nunca como HTML, y la consulta que la alimenta excluye de raíz lo que debe quedar tras un aviso: mensaje inicial en cuarentena, borrado (`@SQLRestriction`) o marcado como **contenido sensible** (`findPreviewableOpeningsByThreadIds`); todo el mundo recibe la misma respuesta, como el resto del listado (ETag público, sin variante para el equipo). `ThreadPreviewFlowTest.sensitiveOpeningsAreNotPreviewed` deja la regla fijada | comprobado |

Comprobado y sin cambio: la trampa de foco de los modales (`FocusOnShowDirective`) no
cambia qué se puede hacer, solo dónde está el foco; la barra inferior enlaza rutas ya
protegidas por sus guardas; `tools/ui-audit` sigue usando una cuenta de demostración y no
toca datos.

## Decimonovena pasada (2026-10-19, v2.140.0): extractos, resaltado y barra inferior

Foco: la ronda U-28…U-32 vuelve a tocar dos sumideros de HTML (el extracto de búsqueda,
ahora a dos líneas, y la vista previa de los listados) y añade lógica de desplazamiento en
el `AppComponent`. Método: relectura de `shared/rich-text.ts` y de la consulta de las vistas
previas; búsqueda de nuevos `[innerHTML]`.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-42 | — | **Sin hallazgo.** `highlightTerms` escapa el texto **antes** de envolver las coincidencias en `<mark>` y escapa también las palabras buscadas al construir la expresión regular (`escapeRegExp(escapeHtml(term))`), así que ni el contenido ni la consulta pueden introducir etiquetas; el único efecto raro es cosmético (buscar «amp» marca dentro de `&amp;`). Los extractos de los listados siguen interpolados como texto y la consulta que los alimenta excluye cuarentena, borrados y contenido sensible. La barra inferior solo cambia una clase CSS según `window.scrollY`; no lee ni escribe nada más | comprobado |

## Vigésima pasada (2026-10-20, v2.140.6 → v2.140.7): herramientas de interfaz y cadena npm

Foco: las dos rondas de utillaje (`snapshots.mjs`, caché de sesión en `browser.mjs`) y una
pasada de `npm audit` sobre la SPA y `tools/ui-audit`, que no se repetía desde la decimoséptima.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-43 | BAJO | `npm audit` en `apps/web-angular`: **0 avisos en producción** (`--omit=dev`) y 24 en desarrollo, todos sin versión corregida publicada: `braces` ≤ 3.0.3 (GHSA-vfj7-8cjw-p6xm, agotamiento de pila con patrones anidados; llega por `webpack-dev-server` → `http-proxy-middleware` → `micromatch`) y `sprintf-js` ≤ 1.1.3 (GHSA-hp3w-g68c-fv3c; por `js-yaml` 3 dentro de `babel-plugin-istanbul`). Ninguno se empaqueta en el navegador ni corre en el servidor: afectan al servidor de desarrollo local y a la cobertura de Jest, con entrada controlada por quien desarrolla. `tools/ui-audit`: 0 avisos. | vigilar: se recogen en la próxima actualización de Angular CLI / Jest cuando publiquen la corrección; `make deps-check` ya los lista |
| — | — | Caché de sesión de las herramientas de interfaz: el token de la cuenta de demostración se escribe en el directorio temporal del sistema con permisos 0600, se valida contra `/api/auth/me` y se puede desactivar (`SERENITY_SESSION_CACHE=`). No entra en el repositorio ni en los artefactos. El limitador de inicios de sesión (8 por cuarto de hora e identificador) queda intacto: la herramienta se adapta a él, no lo relaja. | comprobado |
| — | — | `snapshots.mjs` inyecta un `Date` congelado y una hoja de estilos en la página **solo** en el Chromium de la herramienta (`evaluateOnNewDocument`); nada de eso toca el código servido. | comprobado |

## Vigésima primera pasada (2026-10-20, v2.141.0): la autoridad sobre el contenido ajeno

Foco: B-74 cierra S-40. Método: relectura de los cuatro puntos de decisión antes y después,
búsqueda de otros `isStaff()` que decidan una **acción** sobre contenido ajeno, y prueba de
integración de las tres situaciones (autor, equipo sin clave, miembro con clave).

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-40 | BAJO | Cerrado: `ContentAuthority` responde por `moderation.posts` en `PostService` (editar, retirar), `ThreadService` (etiquetas, prefijo), `ThreadAdminService` (cerrar, fijar, renombrar, mover, retirar, restaurar) y `PostModerationService` (solución). La negativa deja `permission_denied` con la clave en la auditoría, como el resto de comprobaciones. La concesión a un MEMBER **no** arrastra nada más: sanciones (`moderation.bans`), cambio de rol y borrado de cuentas (ADMIN) siguen fuera, comprobado en `ContentAuthorityTest`. | resuelto |
| S-44 | — | **Sin hallazgo** en el resto de `isStaff()` que deciden acciones: muro de perfil (`ProfilePostService`), eventos y recursos son contenidos de otro tipo y conservan el rol a propósito (ADR 0040 §6); la lectura de la cuarentena y de hilos retirados sigue siendo de rol (lectura, no acción). La interfaz muestra las puertas por `canModerateContent()`, pero quien construya la petición a mano recibe el mismo 403. | comprobado |

## Vigésima segunda pasada (2026-10-20, v2.141.1): tokens de color y política de contraste

Foco: la ronda toca solo hojas de estilo, `.a11y-audit.json` y `tools/a11y-audit` (lector
estático de SCSS). Sin superficie nueva: ningún selector, ninguna ruta, ningún dato. La única
observación de seguridad es de accesibilidad como requisito legal (EN 301 549 / WCAG 2.2 AA):
los contadores de reacción y los estados hover quedaban por debajo de AA en el tema claro y
ahora se miden. `npm audit` sin cambios respecto a S-43.

## Vigésima tercera pasada (2026-10-20, v2.141.2): `states.mjs` y los bordes de campo

Foco: la herramienta nueva (`tools/ui-audit/states.mjs`) y el alcance de los cambios de
estilo. La herramienta corre **solo** en el Chromium local, con la misma sesión de
demostración cacheada en 0600 que `audit.mjs` y `snapshots.mjs`, simula puntero y foco sin
enviar formularios (no pulsa, solo `hover()` y `focus()`) y no toca ningún dato: una pasada
deja la base de demostración como estaba (comprobado: `/api/moderation/overview` y los
contadores de `/api/threads/4` idénticos antes y después de medir `/t/4` y `/admin`). Los cambios de la SPA son tokens y reglas de
borde/color; ninguna plantilla, ruta ni enlazado nuevo. `npm audit`: `apps/web-angular`
producción 0, `tools/ui-audit` 0 (sin cambio respecto a S-43).

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Accesibilidad como requisito legal (EN 301 549 / WCAG 2.2 AA): los límites de los campos de formulario estaban en 1.6:1 en toda la aplicación (criterio 1.4.11, 3:1). Resuelto con `--field-border` y verificado por `make a11y-check` (política) y `make ui-states` (navegador, 670 controles, 0 hallazgos). | resuelto |
| — | — | `states.mjs` inyecta una hoja que anula transiciones y lee estilos computados; nada se guarda salvo el TSV que imprime. No deja capturas ni volcados con contenido de usuarios. | comprobado |

## Vigésima cuarta pasada (2026-10-20, v2.141.3): capas de un clic y herramienta de contraste

Foco: `states.mjs` ahora **pulsa** (abre menús y diálogos) y la pregunta es si puede ejecutar
una acción con efectos. Revisión de `LAYERS`: todos los pasos abren un contenedor y ninguno
pulsa un botón que envíe (denunciar y avisar se abren pero el guion solo mide y cierra con
Escape; no rellena ni confirma). Comprobado de nuevo antes y después de la pasada completa:
`/api/moderation/overview` idéntico (incluido `logEntries`, el registro de auditoría) y en
`/api/threads/4` solo sube el contador de vistas, como con cualquier visita.
El cambio de `thread.component.ts` (selector de reacciones) no abre superficie: el mismo
`react()` que ya existía, ahora alcanzable con el ratón. Hallazgo de proceso: la política de
contraste daba verde con 17 tokens del tema oscuro sin leer (selector a dos líneas); ahora
falla, y la prueba lo fija. `npm audit`: sin cambios (S-43).

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-45 | BAJO | **Defecto funcional** encontrado por la herramienta: el selector de reacciones no se abría con ningún clic desde el origen del proyecto (el `document:click` lo cerraba en el mismo tick). Sin impacto de seguridad; afecta a la utilidad del foro y a la paridad con la API (`POST /api/posts/{id}/react` solo era alcanzable por teclado desde los contadores). | resuelto |
| — | — | `make a11y-check` con tokens sin resolver pasaba en verde: una regresión silenciosa del control de accesibilidad (requisito legal). Ahora es fallo (+1 prueba). | resuelto |

## Vigésima quinta pasada (2026-10-20, v2.141.4): la vista de miembro

Foco: la ronda mide la SPA con una cuenta **sin permisos** (`nube_tinta`) y es una ocasión
para comprobar, desde el navegador, que la interfaz de miembro no ofrece lo que la API le
negaría. Con esa sesión `states.mjs` no pudo abrir las capas del equipo (herramientas de
moderación, aviso, prefijo y etiquetas) porque sus disparadores no existen en el DOM —no es
que estén ocultos por CSS—, y el menú «…» ofrece «Copiar enlace» y «Denunciar» en el
mensaje de otro miembro, solo «Copiar enlace» en el del equipo (no se denuncia al equipo
desde ahí) y «Editar», «Eliminar» y «Copiar enlace» en el propio. Coincide con la autoridad
del servidor (ADR 0040). Los cambios son hojas de estilo, dos variables CSS y un atributo
`aria-label`. `npm audit`: sin cambios (S-43).

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos de seguridad. La paridad SPA/API de la vista de miembro queda comprobada desde el navegador (capas del equipo ausentes del DOM, no ocultas). | comprobado |

## Vigésima sexta pasada (2026-10-20, v2.141.5): capas, foco y nada de servidor

Alcance: los cambios de U-43 (cabecera, menús, foco) y el resto de la aplicación en busca de
defectos críticos. Sin cambios en la API ni en dependencias; la SPA no recibe ninguna entrada
nueva: `restoreFocus` solo toma selectores constantes del código y nunca texto de usuario, y
el único `innerHTML` nuevo está en una prueba de Jest. Se revisó que separar `navOpen` de
`menuOpen` no abre nada para quien no debe: los enlaces de la navegación móvil siguen saliendo
de `visibleLinks()` (filtrados por `AuthStore.can`) y el servidor sigue siendo la autoridad.
Comprobaciones vivas sin sesión: `GET /api/moderation/overview` y `POST /api/posts/1/react`
→ 401. `npm audit --omit=dev`: 0. Desde el punto de vista de seguridad **no hay hallazgos**;
desde el de disponibilidad para la persona, dos defectos de interfaz que impedían usar
funciones existentes (menú «…» tapado, cuenta tapada en móvil) y que no eran de seguridad pero
sí de **salida**: en móvil no se podía cerrar sesión desde la cabecera, lo que en un dispositivo
compartido deja la sesión abierta más tiempo del que la persona quería. Queda corregido y con
prueba automática (`covered` en `states.mjs`).

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-46 | MEDIO (higiene de sesión) | En móvil «Cerrar sesión» quedaba bajo la navegación desplegada: la persona no podía cerrar sesión desde la cabecera (sí desde Ajustes). | corregido 2.141.5 |

## Vigésima séptima pasada (2026-10-20, v2.141.6): herramienta, no aplicación

Alcance: solo cambia `tools/ui-audit/states.mjs` (sonda de teclado y dos capas más). La
herramienta corre en local contra la demo con las cuentas de la semilla; las nuevas capas abren
el diálogo de **eliminar un mensaje** y el de **suspender una cuenta** y se cierran con Escape:
se comprobó en el TSV y en la base (los tres mensajes de `/t/4` y el estado de `nube_tinta`
siguen intactos tras cuatro barridos) que medir no ejecuta. Sin cambios en API, SPA ni
dependencias. Revisión general sin hallazgos nuevos; S-43 (dependencias de desarrollo) y la
pausa de Actions siguen como estaban.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Vigésima octava pasada (2026-10-20, v2.141.7): hojas de estilo y herramienta

Alcance: tres hojas de estilo de componente (relleno e interlínea solo en móvil) y
`states.mjs`. Sin superficie nueva: ni plantillas, ni enlaces, ni API. Se repasó que los
rellenos no cambian qué elemento recibe el clic (la medida `covered` sigue a 0 en las 28 rutas
a 390 px con las dos cuentas). `npm audit --omit=dev` 0. Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Vigésima novena pasada (2026-10-20, v2.141.8): reflujo

Alcance: cinco hojas de estilo (anchos mínimos, envoltura, una consulta de medios) y la pasada
de reflujo en `states.mjs`. Sin plantillas nuevas ni cambios de API. Se comprobó que las notas
del equipo, la búsqueda de miembros de administración y la caja de búsqueda siguen enviando lo
mismo (solo cambia el ancho del campo) y que la cabecera de visita conserva `Entrar` y
`Registro` a 320 px (no se oculta ninguna vía de acceso). `npm audit --omit=dev` 0. Sin
hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Trigésima pasada (2026-10-21, v2.141.9): tamaños de letra en `rem`

Alcance: 83 líneas en 17 ficheros de la SPA, todas ellas valores de `font-size` (`git diff` filtrado
por ese patrón deja cero líneas). Sin plantillas nuevas, sin cambios de API, sin dependencias
nuevas. `npm audit --omit=dev` 0. Se comprobó que ningún texto de aviso (crisis, consentimiento,
errores) cambia de tamaño con la raíz por defecto (50/50 capturas idénticas) y que con la raíz
ampliada ninguno queda cortado ni fuera de la pantalla (reflujo 0 en 28 rutas, dos cuentas). Sin
hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Trigésima primera pasada (2026-10-21, v2.141.10): puntos de corte en `em`

Alcance: 85 líneas `@media` en 39 ficheros de la SPA (solo cambia la unidad del umbral) y dos
ficheros de la herramienta de auditoría (`browser.mjs` añade un flag de Chromium que solo afecta al
navegador de pruebas; `states.mjs`). Sin plantillas nuevas, sin cambios de API ni dependencias.
`npm audit --omit=dev` 0. Se revisó que ningún corte oculte vías de acceso o avisos: lo que se oculta
por anchura (rótulos de la barra del equipo, «Ver hilos», nombre de la marca) conserva `title` y
`aria-label` o un enlace equivalente, igual que antes, y ahora también cuando la letra va ampliada.
Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Trigésima segunda pasada (2026-10-21, v2.141.11): menú del móvil y chapas

Alcance: cuatro hojas de estilo (altura máxima del menú, rejilla de la ficha del autor, chapa,
cifras de la clasificación) y una variable de entorno en `states.mjs`. Sin plantillas nuevas, sin
API ni dependencias. `npm audit --omit=dev` 0. Relevante para la seguridad de uso: el menú del móvil
ocultaba «Mensajes» en teléfonos bajos, la vía a las conversaciones privadas (la barra inferior la
conserva, así que había camino alternativo); ahora el menú se desplaza y todos los destinos se
alcanzan con teclado y con el dedo. Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Trigésima tercera pasada (2026-10-21, v2.141.12): desplegables y selector

Alcance: una regla de altura en `app.component.scss`, una directiva nueva de 40 líneas que solo lee
`getBoundingClientRect` y escribe una variable CSS en su propio elemento (sin entrada externa, sin
HTML), su hoja asociada y dos variables de entorno en `states.mjs`. Sin API ni dependencias. `npm
audit --omit=dev` 0. Relevante para la seguridad de uso: «Cerrar sesión» era el control tapado en
teléfonos bajos con letra ampliada; ahora se alcanza (el cierre de sesión seguía disponible desde
Ajustes). Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Trigésima cuarta pasada (2026-10-21, v2.141.13): ficha de miembro

Alcance: `member-card.service.ts` (cálculo de altura y foco; `document.querySelector('.mobile-dock')`
solo lee una medida), `member-hover-outlet.component.ts` (filtro del oyente de `scroll`, Escape),
pruebas, `states.mjs` y un objetivo de Makefile. Sin plantillas con datos nuevos, sin API ni
dependencias. `npm audit --omit=dev` 0. La ficha sigue mostrando solo el perfil público que ya
devolvía la API; el foco tras Escape se limita a enlaces y botones existentes (sin `tabindex`
forzado). Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Trigésima quinta pasada (2026-10-21, v2.141.14): foco no oculto

Alcance: dos propiedades CSS en `html`, un partial de estilos movido sin cambios y una métrica en
`states.mjs`. Sin plantillas, API ni dependencias. `npm audit --omit=dev` 0. Relevante para la
seguridad de uso: con teclado en móvil, los botones de envío y los enlaces de ayuda del pie (024,
112) quedaban bajo la barra al recibir el foco; ahora son visibles al llegar a ellos. Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Trigésima sexta pasada (2026-10-21, v2.141.15): error de formulario a la vista

Alcance: directiva `appErrorFocus` (foco y `scrollIntoView` sobre un elemento ya presente en la
plantilla; no inserta HTML ni lee datos), un contador `attempt` en `new-thread` y `new-conversation`.
Sin API, plantillas con datos nuevos ni dependencias. `npm audit --omit=dev` 0. El texto del aviso es
el mismo que ya se interpolaba (mensajes de validación propios y `error.message` de la API, que ya
pasaba por la plantilla escapado). Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Trigésima séptima pasada (2026-10-21, v2.141.16): nombres accesibles y pistas asociadas

Alcance: atributos ARIA (`aria-label`, `aria-describedby`, `aria-invalid`) sobre campos ya
existentes, una entrada `label` en `PostEditorComponent` y dos reglas en `audit.mjs`. Sin API ni
dependencias; cinco cadenas nuevas en el catálogo (texto fijo, sin datos de usuario salvo el nombre
público del perfil en el muro, que ya se interpolaba en el placeholder). `npm audit --omit=dev` 0.
`aria-invalid` en el alta se deriva del formato y de la disponibilidad que la API ya devolvía: no
revela nada nuevo. Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Trigésima octava pasada (2026-10-21, v2.141.17): campos de las capas de moderación

Alcance: `aria-label` en nueve campos (seis de ellos en el menú de moderación, el diálogo de
suspensión y el panel de rol del perfil), `tabindex=-1` en el selector de archivo del avatar y una
orden nueva del auditor estático (`fields`) que solo lee plantillas. Sin API ni dependencias; cinco
cadenas fijas nuevas en el catálogo. Los nombres no incluyen datos de la persona observada ni
revelan a un miembro que existan controles de moderación (solo se renderizan con permiso, como
antes). `npm audit --omit=dev` 0. Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Trigésima novena pasada (2026-10-21, v2.141.18): interruptores de ajustes

Alcance: `id`/`aria-labelledby`/`aria-describedby` en `settings.component.html` y dos patrones más
en el auditor estático. Sin API, cadenas ni dependencias. Los ids derivan de claves fijas de
preferencias (`notifyReplies-switch-label`…), no de datos de la persona. `npm audit --omit=dev` 0.
Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Cuadragésima pasada (2026-10-21, v2.141.19): pestañas de las consolas

Alcance: SCSS de ajustes, moderación, registros y administración; `safety-terms` pasa a hoja propia
(mismas reglas, más el parcial de consola); un `div` nuevo en la fila de la pausa; 17 rutas más en
las herramientas de medición. Sin API, cadenas ni dependencias. Las pestañas de moderación y
administración siguen tras el mismo `StaffConsoleInterceptor` y las mismas comprobaciones de
permiso de la SPA: medir con la cuenta de administración no abre nada a un miembro (las mismas
rutas redirigen con `nube_tinta`). `npm audit --omit=dev` 0. Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Cuadragésima primera pasada (2026-10-21, v2.141.20): diálogos de las consolas

Alcance: `LAYERS` de `states.mjs` y un bloque en `semilla-demo.py` (solo contra la API local de
demostración, con la cuenta de equipo, y únicamente si no existe ya la sanción). Sin cambios en la
SPA ni en la API. Medir los diálogos no ejecuta la acción: Escape cancela y nunca se pulsa Enter;
la sanción de la semilla se levanta en la misma ejecución, así que la cuenta sigue entrando.
`npm audit --omit=dev` 0. Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Cuadragésima segunda pasada (2026-10-21, v2.141.21): foco al cerrar paneles

Alcance: directiva `appReturnFocus` (lee `document.activeElement` y enfoca un selector fijo de la
plantilla; no inserta HTML ni evalúa texto de usuario: los selectores se construyen con slugs
`[a-z0-9-]` y acentos de etiquetas, siempre dentro de `querySelector`), ids nuevos en botones,
`min-height` de un enlace. Sin API, cadenas ni dependencias. `npm audit --omit=dev` 0. Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Cuadragésima tercera pasada (2026-10-21, v2.141.22): foco en editores en línea

Alcance: `appReturnFocus` sobre selectores formados con ids numéricos de mensajes
(`#post-menu-<n>`, `#wall-edit-<n>`) y uno fijo (`#edit-profile`); orden de búsqueda de
`appFocusOnShow` (solo `querySelector` de selectores constantes); botón «Cancelar» del perfil
(descarta el borrador local, sin llamada). Sin API, cadenas nuevas ni dependencias.
`npm audit --omit=dev` 0. Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Cuadragésima cuarta pasada (2026-10-21, v2.141.23): herramienta de estados

Alcance: solo `tools/ui-audit/states.mjs` (herramienta local, fuera del artefacto desplegado): los
pasos nuevos abren paneles de edición y los cierran con «Cancelar» sin guardar ni enviar nada; el
selector `closeIn` y `returnTo` son constantes del fichero y se evalúan con `querySelector` en el
navegador de pruebas. Sin cambios en API, SPA ni dependencias. `npm audit --omit=dev` 0. Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Cuadragésima quinta pasada (2026-10-21, v2.141.24): foco en los desplegables de cabecera

Alcance: `appFocusOnShow focusSelf` en la campana y el menú de cuenta. Se descartó la variante sin
`focusSelf` porque dejaba el foco en «Cerrar sesión» (dos Enter cerraban la sesión sin querer: un
riesgo de uso, no de seguridad, pero evitable). Sin API, cadenas ni dependencias.
`npm audit --omit=dev` 0. Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Cuadragésima sexta pasada (2026-10-21, v2.141.25): registro y editor

Alcance: el botón «Crear cuenta» deja de estar desactivado por las casillas de consentimiento; la
comprobación sigue en `submit()` del cliente **y**, como siempre, en el servidor (`ageConfirmed`
obligatorio en `POST /api/auth/register`: sin él responde 400), así que no se abre ninguna vía para
registrarse sin confirmar la edad. Barra del editor: solo orden de foco, sin cambios en lo que
inserta. Una cadena nueva en `en.json`. `npm audit --omit=dev` 0. Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Cuadragésima séptima pasada (2026-10-22, v2.141.26): foco tras publicar

Alcance: `revealAndFocus(id)` solo enfoca y desplaza un elemento ya presente por `getElementById`
(ids construidos con la clave pública UUID o el id numérico del mensaje, nunca con texto de
usuario); dos mensajes de éxito por `FeedbackService` (texto fijo del catálogo); `aria-label` del
mapa con cifras numéricas. Sin API ni dependencias. `npm audit --omit=dev` 0. Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Cuadragésima octava pasada (2026-10-22, v2.141.27): foco tras actuar en la consola

Alcance: ids de fila construidos con el id numérico de la entidad (`report-7`, `ban-3`…), nunca con
texto de usuario; `rowNeighbours` y `settleRowFocus` solo enfocan elementos ya presentes en el
documento; el selector de respaldo apunta a la pestaña activa de la propia consola. Seis mensajes de
éxito con texto fijo del catálogo. Las acciones siguen exigiendo confirmación y la autoridad sigue en
la API (`PermissionService`): la mejora solo afecta a qué ocurre en el navegador tras el 2xx. Sin API
ni dependencias. `npm audit --omit=dev` 0. Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Cuadragésima novena pasada (2026-10-22, v2.141.28): `RowFocus` fuera de la consola

Alcance: ids de fila derivados del id numérico, la clave pública UUID o el nombre de usuario
(`[A-Za-z0-9_]` por validación del registro), nunca de texto libre; `RowFocus` solo enfoca
elementos ya presentes y su selector de respaldo es fijo en cada componente. Los mensajes nuevos
con variable (`Cuenta de {name} eliminada.`, `Rol de {name} cambiado a {role}.`) pasan por el
catálogo `i18n` con interpolación de texto (sin HTML). Las acciones conservan confirmación y
autoridad en la API. Sin API ni dependencias. `npm audit --omit=dev` 0. Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Quincuagésima pasada (2026-10-22, v2.142.0): hilo borrado visible para el equipo

Alcance: la visibilidad de un hilo borrado se decide en `ThreadService.visibleThread` y solo cae al
lector sin filtro (`findIncludingHidden`) cuando el lector es equipo (`ForumUser.isStaff()`); la
resolución de la clave pública sin filtro (`findByPublicKeyIncludingHidden`) devuelve el id interno,
que no es secreto, y cualquier otra ruta que lo use sigue pasando por `requireThread` (filtrado) o por
`visibleThread`: `LogicalDeletionFlowTest` comprueba 404 para el autor, para el anónimo por clave
pública y para `/similar` como equipo (sin oráculo de existencia). Los mensajes del hilo borrado se
leen por el instante del borrado (los borrados aparte no aparecen), solo en esa rama. Consultas
nativas con parámetros ligados. Sin migración ni dependencias. `npm audit --omit=dev` 0 (última
lectura válida). Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Quincuagésima primera pasada (2026-10-22, v2.142.1): foco y anuncio de ruta

Alcance: `RouteFocusService` solo enfoca un elemento fijo de la propia plantilla (`#main-content`)
y escribe en la región viva `document.title`, que fija el router desde `app.routes.ts` o los
componentes mediante `Title.setTitle` (texto, nunca HTML; el título de un hilo viene de la API ya
saneado y se interpola como nodo de texto). La URL solo se usa para comparar la ruta sin consulta ni
ancla; no se interpreta ni se escribe en el DOM. Sin API, sin claves nuevas ni dependencias.
`npm audit --omit=dev` 0 (última lectura válida). Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Quincuagésima segunda pasada (2026-10-22, v2.143.0): títulos y esquema

Alcance: `PageTitleStrategy` compone el título con claves del catálogo (`tk`) o con el título de una
etiqueta que viene de la API y pasa por `Title.setTitle` (texto, no HTML); la URL solo se compara.
Abrir la pestaña de `?pestana=` sin navegar no cambia qué pestañas ve cada cual: `visibleTabs` sigue
filtrando por permiso y la API sigue siendo la autoridad. Los cambios de nivel de título son solo
semánticos. Sin API ni dependencias. `npm audit --omit=dev` 0 (última lectura válida). Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |

## Quincuagésima tercera pasada (2026-10-22, v2.143.1): nombres de tablas y enlaces

Alcance: atributos `aria-label` con claves del catálogo o con `group.name` (texto del grupo que ya
se pinta en el `h2` contiguo, interpolado por Angular como atributo, sin HTML). Sin API, sin
dependencias; la regla nueva de `tools/a11y-audit` es análisis estático. `npm audit --omit=dev` 0
(última lectura válida). Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |
## Quincuagésima cuarta pasada (2026-10-22, v2.144.0): estados de carga fallida

Alcance: `app-load-error` interpola el título por `{{ }}` (texto, sin HTML) y el aviso lleva el
`title` del *problem detail* por `problemMessage` (texto); «Reintentar» repite solo `GET`
idempotentes ya autorizados por la sesión; distinguir 404/410 de 5xx no revela nada que la respuesta
no diera ya (el 404 de un hilo oculto para quien no es equipo sigue siendo 404, B-78). El
`MutationObserver` de `RouteFocusService` solo lee `document.title` y se desconecta a los 3 s. Sin
API, sin dependencias. `npm audit --omit=dev` 0 (última lectura válida). Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |
## Quincuagésima quinta pasada (2026-10-22, v2.145.0): precarga y formularios a ciegas

Alcance: la precarga solo adelanta trozos estáticos de la propia SPA (mismo origen, sin datos) y
respeta la preferencia de ahorro de datos; `@defer` no cambia quién ve la puerta de sanción (la
decide `GET /api/me/sanction`, y la API sigue bloqueando a la cuenta). **Hallazgo corregido**: la
pestaña Configuración del foro pintaba el formulario vacío si `GET /api/site` fallaba; un «Guardar»
en ese estado habría escrito nombre, lema, normas y modo de acceso en blanco (integridad de datos,
no confidencialidad; requiere ser administrador y una caída simultánea). Ahora sin valores no hay
formulario. `npm audit --omit=dev` 0 (última lectura válida).

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-47 | MEDIO | Configuración del foro editable con los campos vacíos tras fallar su carga: un guardado dejaba el foro en blanco. | corregido (v2.145.0, `app-load-error` en lugar del formulario; prueba en `admin-failures.spec`) |
## Quincuagésima sexta pasada (2026-10-22, v2.146.0): botones ocupados

Alcance: `appBusy` sustituye al `disabled` durante el envío; el doble envío queda cubierto por el
clic tragado en captura (también el sintético del Enter) y por la guarda `sending()` en los atajos
(comprobado en vivo: un segundo Enter durante el envío no produce una segunda petición). Un botón
«ocupado» sigue siendo un botón: la API valida y limita igual. `ModerationLogComponent` solo lee
`GET /api/moderation/log` con los filtros ya existentes. Sin dependencias. `npm audit --omit=dev` 0
(última lectura válida). Sin hallazgos.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| — | — | Sin hallazgos. | comprobado |
## Quincuagésima séptima pasada (2026-10-22, v2.147.0): diálogos que no esperaban

Alcance: sonda de envíos duplicados sobre los diálogos de denuncia y aviso formal (hilo, muro,
perfil) y revisión de los 48 botones de envío restantes de la SPA. Sin dependencias nuevas.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-48 | MEDIO | `app-report-dialog` y `app-warn-dialog` exponen `busy` pero ningún padre lo enlazaba: un doble Enter en «Enviar denuncia» produjo dos `POST /api/reports` (el servidor rechaza la segunda con 400 «ya denunciado», así que sin daño en datos), pero en «Emitir aviso» el servidor acepta avisos repetidos a propósito (el equipo puede avisar dos veces) y el doble envío habría sumado puntos dobles a un miembro sin que nadie lo decidiera. | corregido en cliente (`reportSending`/`warnSending` + guarda en el manejador; comprobado en vivo: 1 petición); el servidor no deduplica avisos adrede, queda documentado |
## Quincuagésima octava pasada (2026-10-22, v2.148.0): segunda puerta a la configuración

Alcance: al extraer la pestaña «Acceso y seguridad» se revisó qué guarda cada botón de la consola
de administración y con qué datos. Sin dependencias nuevas.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-49 | MEDIO | «Aplicar modo de acceso» (pestaña de seguridad) llama a `saveSiteConfig()`, que envía la configuración completa desde los borradores de la SPA. U-73 (S-47) ocultó el formulario de «Configuración» hasta que `/api/site` responde, pero este bloque no tenía el guardián: con la carga fallida el interruptor se pintaba con el borrador vacío y aplicar habría dejado nombre, lema y normas en blanco. La API valida el nombre (400) pero acepta lema y normas vacíos. | corregido: mismo guardián (`failed().site` → aviso con «Reintentar»; sin `siteConfig()` → «Cargando…») y `saveSiteConfig()` rehúsa sin configuración; prueba en `admin-failures.spec` y sonda en vivo con `/api/site` en 503 |

## Quincuagésima novena pasada (2026-10-24, v2.149.0): lo que el cliente no envía

Alcance: contrato de `PUT /api/admin/site` tras S-49 (qué ocurre en el servidor cuando una consola
envía menos campos de los que hay) y revisión de la entrega de foco de `app-load-error` (ninguna
superficie nueva: no toca datos ni rutas). Sin dependencias nuevas.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-49 | MEDIO | (seguimiento) La corrección de v2.148.0 era solo de cliente: la API seguía tratando un lema, unas normas o un correo ausentes (`null`) como «vaciar», así que cualquier consola antigua o cualquier reintento con borrador incompleto podía dejar la configuración en blanco con un 200. | defensa en profundidad: `SiteConfigService.update` aplica regla de parche a los tres textos (`null` conserva, «» vacía); nombre, registro y modo siguen siendo `@NotBlank`/`@NotNull`. La SPA envía solo nombre, registro y modo desde «Aplicar modo de acceso» y «» explícito para vaciar el correo. `SiteConfigFlowTest.omittedTextsKeepTheirValueAndEmptyStringsClearThem` + 2 specs; comprobado en vivo con `curl` (parche conserva, nombre en blanco → 400) |

## Sexagésima pasada (2026-10-25, v2.150.0): el navegador como segunda barrera

Alcance: qué queda entre un XSS y la sesión si el saneador falla o alguien lo rodea; revisión
de los 13 `[innerHTML]` de la SPA y de todo acceso a sumideros del DOM; recruce de la pila
Java fijada (Boot 3.5.16, Framework 6.2.19, Security 6.5.11, Tomcat 10.1.61, Jackson 2.21.7,
Logback 1.5.34, Micrometer 1.15.12, pgjdbc 42.7.14) con la base de avisos de GitHub a fecha
de hoy; `npm outdated`/`npm audit` de la SPA. Sin dependencias nuevas.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-50 | MEDIO | La CSP (S-04) frena scripts nuevos pero no un XSS **por sumidero del DOM**: una cadena que llegue a `innerHTML`/`eval`/URL de worker corre dentro de los scripts propios. Los 13 `[innerHTML]` pasan por el saneador de Angular y no hay `bypassSecurityTrust*`, pero la garantía era de revisión, no del navegador: bastaba una dependencia futura o un `bypass` bienintencionado. | corregido: `require-trusted-types-for 'script'; trusted-types angular serenity` (ADR 0041); política `serenity` solo firma `/sw.js`; **sin** `angular#unsafe-bypass`. Prueba nueva `make ui-csp` (build de producción + cabeceras reales de nginx + 45 rutas × invitado/sesión): 0 violaciones, worker registrado, texto enriquecido pintado; ensayo negativo (quitar `serenity`) → 1 worker sin registrar + 2 violaciones detectadas |
| S-03 | ALTO | (seguimiento, recruce 2026-10-25) Boot 3.5 sigue sin parches desde 3.5.16; Boot 4.0.9/4.1.2 y Security 7.0.8/7.1.2 salieron el 2026-10-22. Avisos abiertos contra la pila fijada: CVE-2026-47884 (XsltView) y CVE-2026-47890 (SSE con fragmentos de vista), ambos solo corregidos en Framework 7.0.9 y **ambos no aplicables** (la API no tiene vistas; su SSE emite JSON con `SseEmitter`, no fragmentos). Logback y Micrometer ya van parcheados por el BOM de 3.5.16. | aceptado con fecha; sale con B-38 (fase 1) en cuanto haya Maven Central o Actions |
| — | BAJO | Angular 22.2.2 → **22.2.3** (`common/http`: «harden param encoding against prototype pollution»), CLI 22.2.4, angular-eslint 22.6.0, typescript-eslint 8.72.0. `npm audit --omit=dev`: 0. | actualizado; typecheck, lint, 877 pruebas Jest y build en verde |
| — | — | `subresourceIntegrity` evaluado y descartado: el builder inyecta un `importmap` en línea que la propia CSP bloquea; sin CDN la ganancia no compensa un hash por build en nginx (ADR 0041). | documentado |

## Sexagésima primera pasada (2026-10-25, v2.151.0): oír al navegador

Alcance: qué sabe el equipo cuando la CSP o Trusted Types detienen algo en producción
(nada: solo la consola de quien lo sufre); diseño de una entrada anónima segura para los
informes; ensayo en vivo contra el build de producción. Sin dependencias nuevas.

| Id | Nivel | Hallazgo | Estado |
| --- | --- | --- | --- |
| S-51 | BAJO | Las dos barreras del navegador (S-04, S-50) frenaban el XSS **en silencio**: ni un intento de inyección ni una regresión de la política (un `bypass` colado, una extensión escribiendo HTML, un *chunk* nuevo) llegaban al equipo. | corregido: `report-uri /api/csp-report` en la CSP de nginx y `POST /api/csp-report` (ADR 0042) que reduce el informe a directiva, URI bloqueada, documento, origen:línea, disposición y agente, sin cadena de consulta ni fragmento, y lo emite como `WARN` + incidente técnico `csp`. Probado de extremo a extremo: `script.textContent` provocado en Chromium sobre el build real → `require-trusted-types-for ← trusted-types-sink (documento=… origen=…)` en la API |
| — | — | Revisión de la entrada nueva como superficie de ataque: anónima y abierta también en modo privado (un visitante sufre violaciones igual). | acotada: 204 a cualquier cuerpo (legible o no) sin eco, 413 por encima de 2 KiB antes de leer JSON, 429 con `Retry-After` tras 30/h por IP (`RateLimiter`, mismo contador que el resto de escenarios), ≤ 5 informes por lote, campos sin caracteres de control y con tope de 200, sin escritura en base de datos ni vínculo con cuenta; `GET` → 405. Comprobado en vivo: 27 × 204, después 429 |
| — | — | (v2.152.0) Un informe que solo vive en el registro no despierta a nadie. | `serenity_csp_reports_total{directive}` en `GET /api/metrics` y alerta `SerenityCspViolations` en `docs/API.md`; la etiqueta se acota a las directivas declaradas (cualquier otra, `other`) para que un cuerpo anónimo no pueda crear series y agotar la exposición (probado: seis directivas distintas → tres series) |
| — | — | `report-to` + `Reporting-Endpoints` en lugar de `report-uri`. | aplazado con motivo: con ambas presentes Chromium ignora `report-uri` y un endpoint mal resuelto dejaría de avisar en silencio; se migrará cuando pueda verificarse con el dominio real (ADR 0042) |

## Sexagésima segunda pasada (2026-10-25, v2.153.0): un segundo factor que el phishing no retransmite

Pregunta: ¿qué pasa si un miembro —o la administración— escribe usuario, contraseña **y**
código TOTP en una copia del foro? Hasta aquí, el atacante entraba: el TOTP demuestra
posesión de la app, no que la página sea la correcta. Revisión del flujo completo de
segundo factor, del rescate administrativo y de lo que una sesión robada puede desarmar.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-52 | MEDIO | El único segundo factor (TOTP) es retransmisible en tiempo real por una página de *phishing*; las cuentas con permisos de administración no tenían ninguna opción resistente a ello. | corregido: llaves de acceso WebAuthn como segundo factor (B-82, ADR 0043) con verificador propio acotado —atestación `none`, ES256/RS256, CBOR estricto, punto P-256 en curva, `origin`, `rpIdHash`, `challenge` de un solo uso, UP y contador—; retirar una llave exige la contraseña actual (una sesión robada no basta); el rescate administrativo retira TOTP y llaves y lo audita; las firmas rechazadas se auditan como `passkey_rejected`. Pruebas: repetición del reto → 400, clon (contador estancado) y origen ajeno → 401, y verificación en vivo con el autenticador virtual de Chromium (`tools/ui-audit/passkeys.mjs`) |

Sin cambios en la CSP ni en Trusted Types: la SPA solo mueve JSON entre la API y
`navigator.credentials`. `make ui-csp` sigue en 0 violaciones.

## Sexagésima tercera pasada (2026-10-25, v2.154.0): que el factor fuerte llegue a quien más lo necesita

Pregunta: una vez que las llaves existen, ¿quién las usa? Un segundo factor resistente al
*phishing* que nadie del equipo activa no cambia el riesgo real. Revisión de la visibilidad
de la cobertura, del aviso a cada cuenta con permisos y de la configuración del ámbito
WebAuthn en despliegue.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-53 | BAJO | `SERENITY_WEBAUTHN_ORIGINS` admitía un origen cuyo host no pertenece a `rpId` (p. ej. `https://foro.ejemplo.org` con `rp-id=otro.org`): el navegador rechazaría toda ceremonia y el despliegue descubriría el error la primera vez que alguien intentara registrar una llave. | corregido: `WebAuthnProperties` falla al arrancar si algún origen no es `rpId` ni un subdominio suyo (`WebAuthnVerifierTest`, 2 casos nuevos) |
| S-54 | MEDIO | Nadie veía qué cuentas con permisos seguían entrando solo con contraseña o con un código retransmisible; la administración no tenía forma de pedir el segundo paso a quien faltaba. | corregido (B-83): `GET /api/admin/users/second-factor` bajo `admin.audit` con las cuentas ADMIN, STAFF y delegadas ordenadas de más a menos expuestas, bloque «Segundo paso del equipo» en Acceso y seguridad, aviso en la barra del equipo para la propia cuenta y `passkeyCount` en `/api/auth/me`. `TeamSecondFactorTest` comprueba el orden y que una cuenta delegada sin `admin.audit` recibe `403` |

La lista no revela secretos ni claves: solo `totpEnabled`, el número de llaves y la última
actividad de cuentas que ya figuran como equipo en la consola; queda cubierta por el mismo
permiso que el registro de seguridad. La SPA solo la pide cuando `AuthStore.can('admin.audit')`
y la API la exige por su cuenta.

## Sexagésima cuarta pasada (2026-10-25, v2.155.0): enterarse a tiempo

Pregunta: si a pesar de todo alguien entra con una contraseña robada en una cuenta sin
segundo paso, ¿cuándo se entera el titular? Revisión de las señales que llegan a la persona
dueña de la cuenta, y repaso de que toda prueba de contraseña fuera del formulario de
entrada siga bajo el muro de intentos.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-55 | MEDIO | El historial de direcciones de acceso (90 días) solo servía a la investigación de cuentas relacionadas: un inicio de sesión completo desde una dirección nunca usada no avisaba al titular, que es quien puede decir si fue él y reaccionar (cambiar contraseña, cerrar sesiones). | corregido (B-84): tras pasar todos los factores, si hay historial y la dirección no figura, notificación `SECURITY` sin actor, correo `NEW_SIGN_IN` con dirección y hora UTC y `login_new_address` en el rastro; `NewAddressAlertTest` |
| — | verificado | Las pruebas de contraseña fuera de `/login` (`/2fa/enable`, `/2fa/disable`, `/change-password`, `DELETE /auth/passkeys/{id}`, `/login/verify`, `/login/passkey`) pasan por `LoginRateGuard.checkLogin` con la cuenta o el reto como clave; no hay oráculo de contraseña sin cuota. | sin cambios |

La dirección que se cita en el aviso es la del propio acceso del titular, que el foro ya
guardaba; no se añade ningún dato nuevo ni se expone a terceros. La prueba de `AiGatewayTest`
que fallaba de forma intermitente bajo carga (presupuesto de 100 ms para el primer hilo del
pool) pasa a 1 s: no cambia el código de producción.

## Sexagésima quinta pasada (2026-10-25, v2.156.0): lo que puede hacer un token viejo

Pregunta: con el inicio de sesión protegido por contraseña, código y llave, ¿qué puede hacer
quien se hace con el token **después**? Revisión de la vida útil de la sesión frente a las
acciones que cambian la gobernanza del foro, y verificación en vivo con un token firmado con
`iat` de hace veinte minutos contra la consola de administración.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-56 | ALTO | Un token de sesión servía durante todo su plazo (12 h; 30 días con «recordarme») para cambiar roles, delegar permisos, eliminar cuentas, retirar el segundo factor de otra persona y cambiar la configuración del sitio. Un puesto del equipo desatendido, una extensión que lea `sessionStorage` o un XSS residual disponían de ese margen entero; ningún punto volvía a pedir una prueba de identidad. | corregido (B-85, ADR 0044): `@StepUp` con ventana de 10 min sobre `iat` en los cinco endpoints y `StepUpInterceptor` al final de la cadena → `403 step-up-required`; `POST /auth/reauth` (contraseña) y `/auth/reauth/passkey(/options)` renuevan el token sin tocar las demás sesiones, bajo `LoginRateGuard` y con `step_up` en el rastro; la SPA repite la petición original tras el diálogo. `StepUpFlowTest` (3) |
| — | corregido en la propia ronda | La primera prueba en vivo destapó que un `401` por contraseña errónea en el diálogo de reautenticación lo trataba `api-error.interceptor` como sesión caducada y expulsaba a la persona. | `/api/auth/reauth` se suma a los endpoints cuyo `401` es parte del flujo; spec añadido |
| — | verificado | Las lecturas de las consolas (`GET /admin/*`, `/moderation/*`) y el resto de escrituras no cambian: la ventana solo alcanza a las acciones marcadas. Un token viejo sigue abriendo `/auth/me` (`200`) y recibe `403` tipado en `PUT /admin/site` (probado con un token firmado con el secreto de desarrollo). | sin cambios |

La reautenticación no sube `tokenVersion` a propósito: confirmar la identidad no debe
castigar al titular con varios dispositivos; para expulsar a los demás sigue existiendo
`POST /auth/logout-sessions`.

## Sexagésima sexta pasada (2026-10-25, v2.157.0): por dónde se va un archivo entero

Pregunta: tras cerrar la gobernanza a los tokens viejos, ¿qué puede **llevarse** todavía
una sesión robada? Revisión de los puntos que entregan datos en bloque y de las señales que
llegan al titular cuando salen. Se comprobó también que no existe cambio de correo de
contacto desde la sesión (el correo se fija en el alta), con lo que no hay secuestro por
«cambiar el correo y pedir un restablecimiento».

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-57 | ALTO | `GET /members/me/export` entregaba a cualquier portador de la sesión, durante todo su plazo, un solo archivo con mensajes privados, diario de ánimo, correo y ajustes; el titular no veía más señal que una fila de auditoría reservada a la administración. `GET /admin/audit/export` (NDJSON con las direcciones de toda la comunidad) tenía la misma exposición ante un token de administración viejo. | corregido (B-86): `@StepUp` en ambas descargas (`403 step-up-required` con token de más de 10 min; las lecturas corrientes siguen abiertas) y `ExportNotice`: notificación `SECURITY` sin actor, correo `DATA_EXPORTED` con hora UTC y `data_exported` en el rastro en cada descarga; Ajustes lo anuncia. `MemberExportFlowTest` (+1) |
| — | verificado | No hay endpoint que cambie el correo de contacto; `PUT /members/me` solo toca biografía, ubicación, firma y fecha de nacimiento. Pedir la baja, retirar una llave y cambiar la contraseña ya exigen la contraseña actual. | sin cambios |

Tres descargas al día por cuenta acotan el ruido del aviso; el correo solo sale con remitente
configurado y nunca deshace la descarga (mejor esfuerzo, como el resto de avisos de seguridad).

## Sexagésima séptima pasada (2026-10-25, v2.158.0): lo que se lee en bloque

Pregunta: aparte de la exportación (S-57), ¿hay algún otro camino por el que una sesión —o una
cuenta del equipo— lea de golpe lo más íntimo de otra persona? Revisión de conversaciones
privadas y diario de ánimo, y del candidato pendiente `logout-sessions`.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-58 | verificado | Conversaciones: `GET /api/conversations/{id}`, `/messages`, `/read` y `/leave` pasan por `requireMembership` (participante por id de usuario, `404` si no lo es: sin enumeración); la lista solo devuelve las propias; ninguna consola del equipo ni `IsolationService` lee cuerpos de mensajes. Diario de ánimo: `GET /api/mood/me` y `PUT /api/mood/today` solo por `principal`, repositorio sin consulta por usuario ajeno. La exportación personal (S-57) solo incluye mensajes del titular. | sin cambios |
| — | descartado | `@StepUp` en `POST /api/auth/logout-sessions`: la rotación de `tokenVersion` invalida también el token de quien la pide y la SPA vuelve al acceso, así que una sesión robada no obtiene ventaja (ni persiste) usándola; el titular recupera el control con su contraseña. Añadir el muro solo entorpecería el gesto defensivo. | sin cambios |

De paso, en la SPA: el clic que abre la tarjeta de miembro deja de navegar (U-78), pero los
clics con modificador conservan el enlace real, de modo que no hay diferencia observable
entre perfiles existentes e inexistentes antes de pedirlos.

## Sexagésima octava pasada (2026-10-25, v2.159.0): responder a un aviso sin quedarse fuera

Pregunta: cuando el titular recibe «acceso desde una dirección nueva», ¿qué puede hacer y a
qué precio? Solo tenía `logout-sessions`, que le expulsa a él también; además el propio aviso
le decía «cierra las demás sesiones desde Ajustes», cosa que no existía.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-59 | MEDIO | Sin forma de expulsar las sesiones ajenas conservando la propia; el aviso prometía una acción inexistente. Diseño elegido: `POST /auth/logout-others` rota `tokenVersion` y devuelve un token nuevo al que llama. Como —a diferencia de `logout-sessions`— el que llama **se queda dentro**, un token robado podría usarlo para expulsar al titular y permanecer: por eso lleva `@StepUp` (hay que demostrar contraseña o llave en los últimos 10 minutos). | corregido (B-88): endpoint, rastro `sessions_revoked_others`, botón en Ajustes, `LogoutOthersFlowTest` + sonda en vivo (otro dispositivo 401, este 200, sesión de la SPA sustituida) |

## Sexagésima novena pasada (2026-10-25, v2.159.1): las herramientas que viven fuera del perímetro

Pregunta: `StaffPerimeterTest` (S-27) prueba que todo lo mapeado bajo `/api/admin/**` y
`/api/moderation/**` rechaza a miembros e invitados; pero las herramientas del equipo que
cuelgan de rutas corrientes (`/threads/{id}/move`, `/posts/{id}/pin`, `/reports/{id}/resolve`,
`/tags/{slug}`…) dependen de que **cada** manejador recuerde su comprobación. ¿La recuerdan
todas, y antes de hacer nada?

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-60 | verificado | 17 herramientas fuera de los prefijos, con hilo, mensaje, denuncia, etiqueta y entrada de muro reales y cuerpos válidos: quien no es ni equipo ni autor recibe `403` en todas (ni `200`, ni `404` que delate existencia, ni `400` que describa el esquema), el invitado `401`, y el hilo conserva título, estado y denuncia abierta. | sin cambios; `StaffToolsOutsidePerimeterTest` queda como guardia: una herramienta nueva fuera del perímetro se añade a su lista |

## Septuagésima pasada (2026-10-25, v2.160.0): lo que es del autor y lo que es del equipo por rol

Pregunta: S-60 recorrió las herramientas del equipo fuera del perímetro. Quedaban dos familias
con la misma dependencia de «que cada manejador recuerde su comprobación»: las acciones que
solo el **autor** (o el equipo) puede hacer sobre su propio contenido —editar y borrar un
mensaje, cerrar su encuesta, actuar en una conversación privada— y las que son del equipo
**por rol** y no por permiso delegado (calendario y recursos), que no pasan por
`StaffConsoleInterceptor` ni por `PermissionService`.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-61 | verificado | 12 acciones con hilo, mensaje, encuesta, conversación, evento y recurso reales y cuerpos válidos: `PUT`/`DELETE /posts/{id}` y `POST /threads/{id}/poll/close` responden `403` a quien no es autor; `POST /conversations/{id}/messages|read|leave` responden `404` a quien no participa (la existencia misma es privada); `POST|PUT|DELETE /events[/{ref}]` y `/categories/{slug}/resources[/{ref}]` responden `403` a un miembro; el invitado recibe `401` en las 12 (el `permitAll` de `/api/events/**` y `/api/categories/**` es solo `GET`, `PublicRoutes.PUBLIC_GET`). El mensaje conserva su texto, la encuesta sigue abierta, la conversación tiene un mensaje y el evento sigue publicado. | sin cambios; `AuthorAndTeamToolsTest` queda como guardia: una acción nueva de autor o de rol se añade a su lista |

## Septuagésima primera pasada (2026-10-25, v2.161.0): el perímetro anónimo

Pregunta: las rutas que `PublicRoutes` abre al invitado llegan a su manejador sin principal.
Un manejador que lo desreferencie sin guarda responde `500` en cada visita anónima: traza en
el registro, ruido gratuito y una pista de qué rutas tienen un camino sin probar. ¿Lo hace
alguno? Un barrido estático de los `@GetMapping` bajo prefijos públicos solo señaló
`GET /posts/{postId}/edit-history`, que no es pública (solo `location` y `reactions` lo son).

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-62 | verificado | 56 rutas públicas del mapeo vivo (variables rellenas, cuerpo `{}`): 27×`200`, 14×`404`, 12×`400`, 1×`204` (`csp-report`), 1×`403` (`/api/metrics` sin token) y un único `401`, el canal SSE `/notifications/stream`, que por diseño exige su ticket de un solo uso porque `EventSource` no envía cabeceras. Ningún `5xx`. | sin cambios; `AnonymousReadPerimeterTest` queda como guardia: una ruta pública nueva que falle sin sesión rompe la prueba |

## Septuagésima segunda pasada (2026-10-25, v2.162.0): los topes de las lecturas públicas

Pregunta: sin sesión no hay límite por cuenta; una lectura pública con `size` o `limit` sin
tope sería la forma más barata de hacer trabajar a la base de datos gratis. `Pagination.limited`
acota a 100, pero varias rutas (`/members/highlights?limit`, `/presence/online?limit`,
`/tags?limit`, `/members/birthdays?windowDays`, `/threads/{id}/similar?limit`…) llevan su
propio parámetro. ¿Lo acotan todas?

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-63 | verificado | 15 lecturas públicas con parámetro de tamaño (del mapeo vivo y las firmas de los manejadores), con foro, hilo, etiqueta y miembro reales detrás de las variables de ruta, pedidas con `1000000`, `2147483647`, `0` y `-5`: paginadas (`members`, `whats-new`, `events`, `categories/{slug}/threads`, `tags/{slug}/threads`, `members/{u}/wall`, `categories/{slug}/resources`, `threads/{id}`) → 100 como máximo; `tags` y `tags/search` → 15; `members/highlights` → 6; `members/birthdays` → la ventana se acota sin desbordar; `presence/online` → 0 en pruebas; `threads/{id}/similar` → `400` fuera de rango. Ninguna `5xx`, ninguna sin probar por `404`. | sin cambios; `PublicListCapsTest` queda como guardia: una lectura pública nueva con tamaño elegible se recorre sola |

## Septuagésima tercera pasada (2026-10-25, v2.163.0): lo que teclea el usuario dentro de un `LIKE`

Pregunta: la búsqueda indexada acota longitud (200) y palabras (12) y pasa por el analizador;
pero el filtro por nombre de usuario es un `LIKE` con lo tecleado dentro. ¿Se cuela algo?

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-64 | MEDIO | Sondeo con `%`, `_`, `\`, `a\`, `a%b`, `'`, `"`, `!`: en `/members?q=` (y sus variantes con `rank=`) y en la búsqueda rápida y por miembros, `%` devolvía el directorio entero, `_` valía por cualquier carácter y `a%b` encontraba `a_b`. En H2 una barra invertida final devolvía una página vacía; en PostgreSQL —el carácter de escape por defecto— `LIKE pattern must not end with escape character` es un `500` reproducible por cualquiera sin sesión. Sin inyección (parámetros ligados), pero sí un error de servidor a demanda y un filtro que no decía lo que prometía. Las consultas derivadas de Spring Data (`findByTitleContainingIgnoreCase…` en etiquetas) ya escapaban por sí mismas. | corregido: `common/LikePattern.literal` escapa `!`, `%` y `_`; las tres consultas declaran `escape '!'` y los métodos públicos del repositorio son `default` que escapan antes de llamar a la consulta, de modo que ningún llamante puede olvidarlo; `LikePatternTest` y `MemberDirectoryFlowTest.wildcardsAndTheEscapeCharacterAreTakenLiterally` |

## Septuagésima cuarta pasada (2026-10-25, v2.163.1): SQL dinámico y consultas nativas

Pregunta: tras S-64, ¿queda algún otro sitio donde lo tecleado o un parámetro de la URL se mezcle
con SQL sin ligar, o donde un `ORDER BY` se construya a partir de texto del cliente?

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-65 | verificado | Revisadas las seis consultas `nativeQuery = true` (`WordFilterRepository`, `PushSubscriptionRepository`, `PostRepository`, `ForumThreadRepository`, `EmailDigestSubscriptionRepository`, `SafetyTermRepository`): todas con parámetros ligados. `SearchIndexQuery` compone el `ORDER BY` mediante un `switch` sobre `SearchFilters.ORDERS` (`relevance|newest|oldest|replies`; cualquier otro valor es `400` en la validación del filtro) y liga los términos como `:q0..n` y `:prefix`; `SearchAnalyzer` descarta todo lo que no sea letra o dígito, así que ningún comodín ni carácter de escape llega a los `LIKE` de prefijo. El cuerpo JSON ya estaba acotado por `RequestBodyLimitFilter` (S-23, `413`) y nginx con `client_max_body_size 2m`. | sin hallazgo; guardia `SearchAnalyzerTest.queryTermsNeverCarryLikeWildcardsOrEscapes` para que un cambio futuro en el analizador no abra el hueco |

## Septuagésima quinta pasada (2026-10-25, v2.164.0): entradas sin Bean Validation y la clave de firma

Pregunta: ¿qué entra en la API sin pasar por `@Valid` —parámetros de consulta sueltos, cabeceras,
el fichero del avatar— y qué pasa si el despliegue no es el que `prod` supone?

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-66 | MEDIO | La clave JWT de `application.yml` es un literal del repositorio. `application-prod.yml` la elimina y S-09 lo dio por aceptado («riesgo únicamente si alguien ejecuta el jar a pelo sin perfil»), pero (a) un despliegue con el perfil `postgres` sin `prod` la hereda tal cual, y (b) nada impedía definir `SERENITY_JWT_SECRET` con ese mismo literal copiado de la documentación. En ambos casos cualquiera firma un token de administrador válido. Sin hallazgo en el resto de la pasada: los `@RequestParam` de texto están acotados (`q` de miembros truncado, nombre contra la expresión regular, filtros de búsqueda y `rank`/`sort` contra listas cerradas con `400`), `X-Request-Id` se acepta sólo si cumple `^[A-Za-z0-9-]{8,64}$`, `X-Forwarded-For` sólo con saltos declarados y literal de dirección, el avatar se valida por formato real y tope de píxeles antes de decodificar, el reinicio de contraseña liga el HMAC al hash vigente (1 h, 3/h por cuenta, `202` uniforme) y el TOTP de inicio de sesión se consume una vez. | corregido: `config/SigningKeyGuard` aborta el arranque si la clave es la publicada y hay perfil `prod` o `postgres`; en local avisa. `SigningKeyGuardTest` (constante = `application.yml` real; `postgres` solo; `prod` con la clave pegada; clave propia y desarrollo arrancan) |

## Septuagésima sexta pasada (2026-10-25, v2.165.0): lo que `postgres` hereda de desarrollo, y lo que H2 no ve

Pregunta: después de S-66, ¿qué otros valores de desarrollo recibe un despliegue con el perfil
`postgres` sin `prod`? Y, ya con PostgreSQL ejecutable en el entorno del agente, ¿qué dice el motor
de producción que H2 calla?

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-67 | ALTO | `make postgres-smoke` (recuperado: el bundle no traía `postgresql` ni `flyway-database-postgresql`; se repusieron con SHA-1 cotejado) falla en `GET /api/members/me/export` con `500`: `MemberExportService.export` es `@Transactional(readOnly = true)` y desde la 2.157.0 llama a `ExportNotice.tell`, que inserta una notificación en la misma transacción. H2 no aplica el modo de solo lectura; PostgreSQL responde `cannot execute INSERT in a read-only transaction`. La exportación —derecho de portabilidad— llevaba ocho versiones rota en producción. Barrido del resto de métodos `readOnly`: `StepUpService.withPassword` audita con `REQUIRES_NEW` (transacción propia, correcto) y `PasswordResetService.request` reenvía correo sin escribir. | corregido: la transacción del export deja de ser de solo lectura (escribe aviso y auditoría); `PostgresSmokeTest` 8/8 y `postgres-migrate` 57/57 en verde |
| S-68 | ALTO | `application-postgres.yml` no redefinía `serenity.seed-demo-data`, así que `postgres` sin `prod` sobre una base vacía creaba `admin`, `EquipoSerenidad` y cuatro cuentas más con `Serenidad2026`, contraseña escrita en este repositorio. Misma familia que S-66: el despliegue «a medias» que `prod` no cubre. | corregido: `postgres` apaga la semilla salvo `SERENITY_SEED_DEMO_DATA=true`; `DemoSeedPolicy` ignora la petición con `prod` activo (en cualquier orden de perfiles) y avisa en el log cuando se siembra PostgreSQL; `PostgresProfileTest` + smoke con la semilla pedida explícitamente |

## Septuagésima séptima pasada (2026-10-26, v2.166.0): las escrituras de seguridad en el motor de producción

Pregunta: S-67 mostró que una ruta puede pasar la suite H2 y fallar en PostgreSQL. Las rutas de
seguridad de cuenta añadidas desde la 2.104 (reautenticación, `@StepUp`, segundo factor, llaves
de acceso, restablecimiento, cierre de sesiones) solo se habían probado en H2. ¿Alguna escribe
donde PostgreSQL no lo permite, o depende de un tipo o un orden que H2 perdona?

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-69 | MEDIO | Cuarta historia de `PostgresWriteSmokeTest` («Escrituras de seguridad de cuenta»): `POST /api/auth/reauth`, `GET /api/members/me/export` tras el paso de confirmación, `POST /api/auth/logout-others`, `POST /api/auth/2fa/setup` + `enable` + `disable` (código real vía `security/TotpCodes`), `POST /api/auth/passkeys/options` + `POST /api/auth/passkeys` + `DELETE /api/auth/passkeys/{id}` (cuerpo `{currentPassword}`), `POST /api/auth/reauth/passkey/options` + `POST /api/auth/reauth/passkey`, `POST /api/auth/password-reset` y la confirmación con el enlace del correo, y la lectura de la cola de auditoría. 17 pasos, todos `2xx` sobre PostgreSQL 16.2; las notificaciones y correos de seguridad llegan. | verificado: sin divergencia H2/PostgreSQL en estas rutas; la historia queda en `make postgres-smoke` (9/9) para que una futura transacción de solo lectura o un tipo no portable no vuelva a pasar inadvertido |

## Septuagésima octava pasada (2026-10-26, v2.167.0): el SQL que se escribe a mano

Pregunta: con PostgreSQL ejecutable en el entorno, ¿qué SQL nativo hay, está parametrizado, y hay
algún punto donde H2 y PostgreSQL puedan responder distinto sin fallar (un `timestamp` que vuelve
redondeado, un `LIKE` con comodines del usuario, un `ORDER BY` concatenado)?

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-70 | MEDIO | Inventario: 10 `@Query(nativeQuery = true)` (filas ocultas, `revive` de filtros y términos, recuentos), `EntityManager.createNativeQuery` en `PersonalDataEraser` (14 tablas, `?1`), `EmailVerificationMaintenance` (3) y el índice de búsqueda (`SearchIndexQuery` construye el `WHERE` con `:qN`/`:prefix`, el `ORDER BY` sale de un `switch` cerrado y el prefijo `LIKE` solo recibe `[a-z0-9]` del analizador), y `JdbcTemplate` en `RecordAuditRepository` (tabla desde una enumeración, filtros con `?`). Ningún fragmento concatenado procede del usuario. Riesgo residual revisado: el restore de un hilo busca sus mensajes por `deleted_at = :moment` y el instante sale de la propia fila (misma precisión que los mensajes), no de memoria. | verificado: sin inyección ni sintaxis no portable; `PostgresWriteSmokeTest` comprueba ahora que tras borrar y restaurar un hilo vuelve el mismo número de mensajes (2 → 2 sobre PostgreSQL 16) |

## Septuagésima novena pasada (2026-10-26, v2.168.0): lo que pasa cuando dos personas escriben a la vez

Pregunta: la suite H2 atiende una petición cada vez. ¿Qué escrituras dependen de ese orden
sin saberlo? Candidatas: los contadores desnormalizados, los votos de encuesta y las reacciones
duplicadas. Se ensayó con peticiones realmente simultáneas sobre PostgreSQL 16
(`PostgresConcurrencyTest`: ocho miembros, barrera de salida, una petición cada uno).

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-71 | ALTO | **Pérdida de actualizaciones en los contadores**. `posts.like_count`, `users.likes_received`, `forum_threads.reply_count` y `users.post_count` (y los `like_count` del muro) se incrementaban en memoria (`set(get() + 1)`) y se escribían al confirmar; con `READ COMMITTED` dos transacciones leen el mismo valor y la última pisa a la primera. Medido: ocho respuestas simultáneas a un hilo → `reply_count = 1`. Afecta a lo que la comunidad ve (respuestas por hilo), a la clasificación y a los trofeos (reacciones recibidas). Votos de encuesta, reacciones y agradecimientos duplicados están cubiertos por sus restricciones únicas (`uq_votes_user_poll`, `uq_reaction_user_post`, `uq_thanks_user_post`): la segunda petición del mismo miembro falla, no corrompe. | corregido: bloqueo de fila `FOR UPDATE` en la primera carga de la transacción y orden fijo mensaje → hilo → miembro (ADR 0045); `RowLocks` relee bajo bloqueo lo ya cargado; `PostgresConcurrencyTest` en `make postgres-smoke` (10/10): 8 reacciones → `like_count` 8 y `likes_received` 8; 8 respuestas → `reply_count` 8 |

## Octogésima pasada (2026-10-26, v2.169.0): la misma escritura dos veces en el mismo instante

Pregunta: la pasada anterior cubrió los contadores; ¿qué hace el resto de escrituras con estado
cuando llegan duplicadas a la vez (doble clic, dos pestañas, un cliente que reintenta)? Se
inventariaron las restricciones únicas de las migraciones PostgreSQL (seguir, favorito, vigilar
hilo y etiqueta, reacción, agradecimiento, voto, resumen por correo, nombre y correo de usuario,
llaves de acceso, suscripciones push…) y los manejadores de `RestExceptionHandler`: ninguno
atendía `DataIntegrityViolationException` ni los fallos de bloqueo. Se ensayó con dos peticiones
idénticas del mismo miembro en el mismo instante sobre PostgreSQL 16 (`PostgresConcurrencyTest`,
segunda prueba).

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-72 | MEDIO | **El duplicado simultáneo acababa en 500**. El servicio comprueba «todavía no» (`existsBy…`) y guarda; con dos transacciones a la vez ambas pasan la comprobación y la restricción única detiene la segunda al confirmar. Sin manejador, la excepción caía en el 500 genérico: traza `ERROR` en el registro, incidente técnico en la consola y una respuesta que al cliente le dice «fallo del servidor» cuando la operación ya estaba hecha. Medido: `follow=[201, 500]`, `thank=[200, 500]`, `tag watch=[200, 500]`, `digest=[202, 500]`, `register=[201, 500]` (favorito y vigilar hilo ya respondían 200/200). No corrompe datos —la restricción hace su trabajo— pero ensucia el registro de errores que el equipo vigila y, en el alta, un atacante podía fabricar incidentes a voluntad con dos registros gemelos. | corregido: `DataIntegrityViolationException` → `409` con el mismo detalle que la ruta secuencial y un WARN sin incidente; `PessimisticLockingFailureException` (interbloqueo, espera agotada, posible desde los bloqueos de la 2.168.0) → `409` + `Retry-After: 1`. `PostgresConcurrencyTest` (11/11) exige que ninguna de las siete escrituras dobles responda 5xx, que el alta gemela sea exactamente `{201, 409}` y que el doble «seguir» deje una sola fila y `followersCount = 1`; `UnexpectedErrorHandlingTest` fija los dos manejadores en H2 |

Comprobado sin hallazgo en la misma pasada: favorito y vigilar hilo (ambos responden 200/200 al
doble: el segundo encuentra la fila del primero o la alterna, nunca falla); denuncias (`409` por
comprobación previa y sin restricción única: el duplicado simultáneo dejaría dos denuncias
abiertas del mismo denunciante, que el equipo resuelve de una en una —aceptado, no es corrupción
ni fuga—); y las reacciones, que desde la 2.168.0 bloquean el mensaje antes de leer el estado y
por tanto se serializan.

## Octogésima primera pasada (2026-10-26, v2.170.0): lo que el perfil cuenta de una persona

Pregunta, al rehacer la pestaña «Información» del perfil: ¿qué sabe un visitante de un
miembro a través de `GET /api/members/{username}`, y qué guarda la base en el historial? Se
revisaron el DTO del perfil para los tres lectores (anónimo, miembro, dueño), el mapeo de
Envers sobre `users` y las dos adiciones de esta versión (`signature`, `threadCount`).

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-73 | — | **Sin hallazgo.** El perfil de otra persona no lleva `email`, `lastIp` ni `birthDate` (solo día-mes y edad mientras el miembro los muestre, S-06); `warningPoints` solo al dueño y al staff (`MemberCardPrivacyTest`). La firma que ahora viaja en el perfil ya era pública bajo cada mensaje y usa la misma regla (`SettingsService.signatureOf`): apagarla la quita de los dos sitios a la vez. Los campos personales de `users` (biografía, ubicación, firma, género, nacimiento, correo, hash, IP, secreto TOTP) están `@NotAudited`: Envers solo conserva nombre, rol, estado de TOTP y sanciones, de modo que borrar una biografía la borra de verdad. Por eso se descarta el «historial de ediciones del perfil» que figuraba en el backlog. | `MemberCardPrivacyTest.theProfileSignatureFollowsTheSameRuleAsTheMessages` fija ausencia de `email`/`lastIp`/`birthDate` en el perfil ajeno y la firma apagada en perfil y anónimo |

## Octogésima segunda pasada (2026-10-26, v2.171.0): qué puede hacer una sesión robada con la seguridad de la cuenta

Pregunta: la ADR 0044 cubrió las acciones de gobernanza y `logout-others`; ¿qué escrituras
que cambian **quién puede entrar en una cuenta** siguen aceptando cualquier token válido? Se
listaron las rutas de `/api/auth/**` y `/api/members/me/**` que alteran credenciales o
factores, con la prueba que cada una exige (contraseña en el cuerpo, código TOTP, `@StepUp`,
nada).

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-74 | ALTO | **Alta y baja del segundo factor sin prueba reciente.** `2fa/setup` y `2fa/enable` solo pedían la sesión y el código del secreto recién generado (que genera el propio atacante); `passkeys/options` y `POST passkeys`, solo la sesión. Con un token robado se podía inscribir un autenticador ajeno (el dueño queda fuera en el siguiente acceso, hasta que un administrador reinicie el factor) o añadir una llave que sobrevive al cambio de contraseña. El correo de aviso (`TOTP_ENABLED`) avisaba a posteriori; no impedía nada. | corregido: `@StepUp` en las cinco rutas; `DELETE passkeys/{id}`, `change-password` y la baja de cuenta ya llevan la contraseña en cada llamada (prueba más fuerte, sin duplicar diálogo). `StepUpFlowTest.secondFactorChangesNeedARecentProofToo`; `make postgres-smoke` 11/11 con la historia de seguridad intacta |
| — | BAJO | `tokenVersion` se incrementaba con «leer, sumar, escribir» sin bloqueo en cuatro rutas de revocación. Dos revocaciones simultáneas desde dos dispositivos (cambio de contraseña + «cerrar las demás») leían el mismo valor y la sesión nueva de la primera quedaba viva para la segunda. Sin vector para un atacante (ambas rutas exigen prueba), pero es el mismo defecto de S-71. | corregido: `findByUsernameForUpdate` en `changePassword`, `revokeSessions`, `revokeOtherSessions` y `PasswordResetService.confirm` (ADR 0045) |

## Octogésima tercera pasada (2026-10-26, v2.172.0): ¿qué cambios en la cuenta pasan sin aviso, y qué puede hacer una cuenta con los dispositivos que registra?

Pregunta doble. Primera: tras S-74, cada cambio de credencial o factor debería dejar un recibo
al dueño (correo y, cuando procede, aviso de seguridad en la bandeja). Se inventariaron todos
los emisores de `AccountSecurityMailer.tell` y de avisos `NotificationType.SECURITY`. Segunda:
los recursos que una cuenta registra sin techo (llaves, dispositivos push, sesiones) y qué
coste externo producen.

| Cambio | Correo | Aviso en bandeja |
|---|---|---|
| Cambio de contraseña (con la actual) | `PASSWORD_CHANGED` | — |
| **Restablecimiento por enlace de correo** | **ninguno** → S-75 | — |
| TOTP activado / desactivado | `TOTP_ENABLED` / `TOTP_DISABLED` | — |
| Llave añadida / retirada | `PASSKEY_ADDED` / `PASSKEY_REMOVED` | — |
| Reinicio del segundo factor por un administrador | propio de `SecondFactorRecoveryService` | SECURITY |
| Acceso desde una dirección nueva | `NEW_SIGN_IN` | SECURITY |
| Exportación de datos | `DATA_EXPORTED` | SECURITY |
| Solicitud de baja | `DELETION_REQUESTED` | — |
| Cerrar las demás sesiones / todas | — (acción del dueño con prueba reciente) | — |

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-75 | MEDIO | **El restablecimiento por correo no dejaba recibo.** `PasswordResetService.confirm` auditaba `password_reset` y cerraba las sesiones, pero no avisaba al dueño. Quien tuviera acceso pasajero al buzón (un portátil compartido, un reenvío olvidado) podía pedir el enlace, cambiar la contraseña y borrar los dos correos; el dueño solo lo notaba al no poder entrar, sin saber cuándo ni por qué. El resto de cambios de credencial ya avisaba. | corregido: `AccountSecurityMailer.Event.PASSWORD_RESET` («Contraseña restablecida en …», sin enlace alguno, nunca un oráculo: los intentos fallidos no envían nada). `PasswordResetFlowTest` exige el segundo correo |
| S-76 | MEDIO | **Dispositivos push sin techo por cuenta.** `PUT /api/notifications/push/subscription` admitía endpoints HTTPS públicos ilimitados por miembro y cada notificación se convierte en una petición HTTPS por fila (`PushDeliveryService.deliver`). Una cuenta podía registrar miles de «dispositivos» apuntando a un host ajeno y provocar que el foro lo inundara con cada mención que ella misma se procura desde otra cuenta (amplificación con el servidor como origen), además de crecer sin límite en `push_subscription`. Las llaves ya tenían techo (`PasskeyService.MAX_PER_USER = 5`) y las sesiones son JWT sin estado. | corregido: `PushSubscriptionService.MAX_PER_USER = 8`; al entrar el noveno se retira el más antiguo (borrado lógico, rastro intacto). `WebPushFlowTest.anAccountKeepsAtMostEightDevicesAndTheOldestGivesWay` |

## Octogésima cuarta pasada (2026-10-26, v2.173.0): presupuestos de alta y restablecimiento, y la salida HTTPS que elige un miembro

Dos preguntas. Primera, la que dejaba el backlog: ¿alguien puede inundar buzones o enumerar
cuentas con `register`, `password-reset`, `password-reset/confirm` y `verify-email`? Segunda,
continuación de S-05/S-76: cuando el foro hace el POST a un endpoint push que registró un
miembro, ¿qué direcciones resueltas sigue aceptando?

**Presupuestos (sin hallazgo).** Las cuatro rutas pasan por `LoginRateGuard` con clave por IP
(`register|ip`, `password-reset|ip` compartida entre petición y confirmación, ventana de una
hora, techo `registerPerHour`); además `PasswordResetService.request` limita a 3 por cuenta y
hora y `EmailVerificationService.resendLink` a `RESENDS_PER_HOUR` por cuenta. La petición de
restablecimiento responde 202 siempre (ADR 0036), el enlace va atado al hash que sustituye
(un solo uso) y el alta repetida devuelve 202 uniforme con remitente configurado (ADR 0035).
Nada que corregir.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-77 | BAJO | **Rangos internos que las banderas del JDK no conocen.** `WebPushSender.safeEndpoint` resolvía el nombre en el momento del envío y descartaba loopback, enlace local, multidifusión y `isSiteLocalAddress()`; pero esa bandera solo cubre RFC 1918 y el obsoleto `fec0::/10`. Un nombre público que resolviera a IPv6 de uso local (`fc00::/7`, habitual en redes de contenedores y en los metadatos de instancia IPv6 de algún proveedor), a CGNAT (`100.64.0.0/10`), a `198.18.0.0/15`, `192.0.0.0/24`, `0.0.0.0/8` o a direcciones IPv4 embebidas (`64:ff9b::/96`, `2002::/16`) pasaba. SSRF ciega (POST con cuerpo cifrado, sin seguir redirecciones, 5 s, respuesta que el miembro no ve), de ahí la severidad. | corregido: `security/PrivateNetwork.isInternal` reúne banderas del JDK y rangos faltantes; `WebPushSender` la usa en cada envío. `PrivateNetworkTest` (45 casos, dentro y fuera) |

## Octogésima quinta pasada (2026-10-26, v2.174.0): escrituras sociales sin presupuesto y la campana como timbre

Pregunta: `PostingRateGuard` cubre hilos, respuestas, muro, mensajes privados y reportes; ¿qué
otras escrituras de un miembro producen un efecto en **otra** persona y van sin techo? Se
recorrieron los emisores de `NotificationService.notify` y las rutas de escritura que no pasan
por ningún guard: seguir, reaccionar, marcadores, vigilancias, ignorar, estado de ánimo.
Marcadores, vigilancias e ignorar solo tocan filas del propio miembro, acotadas por hilos o
miembros existentes; el estado de ánimo es una fila por día. Quedaban dos.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-78 | MEDIO | **Reaccionar y seguir hacían sonar la campana ajena sin límite ni memoria.** `POST /posts/{id}/react` y `POST /members/{u}/follow` no pasaban por ningún presupuesto, y cada alta creaba un aviso nuevo, un evento SSE y un Web Push por dispositivo (hasta 8). Quitar y volver a poner la reacción —o dejar de seguir y seguir— en bucle convertía el móvil de la víctima en un timbre de acoso a coste cero, en un foro donde quien lo recibe puede estar en un mal momento; el «ignorar» solo sirve después del primer aviso. | corregido en dos capas: presupuesto `posting.social-actions-per-hour` (120 por cuenta y hora, un solo cubo para ambos gestos; `429` con `Retry-After`) y `NotificationService.notifyOnce`, que no repite el aviso si ese actor ya avisó a ese destinatario por ese mismo objeto (misma reacción sobre el mismo mensaje, mismo seguimiento). `SocialFloodTest` (dos bucles de tres idas y vueltas → una sola campana), `PostingRateGuardTest.reactionsAndFollowsShareOneSocialBucket` |

## Octogésima sexta pasada (2026-10-26, v2.175.0): los demás gestos que hacen sonar la campana

Continuación de S-78: se recorrieron todos los emisores de `NotificationService.notify` con
actor y se clasificaron por quién puede repetirlos a voluntad. Los del equipo (sanciones,
veredictos, roles, avisos) exigen permisos y quedan auditados; respuestas, menciones, mensajes
privados y publicaciones en muro pasan por sus presupuestos (`post`, `message`, `wall`);
«marcar solución» solo lo hace el autor del hilo sobre sus propios hilos. Quedaban tres
alternadores sin presupuesto ni memoria.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-79 | MEDIO | **Gracias y «me gusta» de muro como timbre.** `POST /posts/{id}/thank`, `POST /profile-posts/{id}/like` y `POST /profile-posts/comments/{id}/like` alternaban sin presupuesto y cada alta avisaba de nuevo (campana, SSE y Web Push), igual que las reacciones antes de S-78. Los «me gusta» de muro guardan el aviso sin identificador del objeto, así que no cabía la memoria exacta por mensaje. | corregido: los tres pasan por el presupuesto social (`checkSocial`); las gracias usan `notifyOnce` (una por mensaje y autor); los «me gusta» de muro, `notifyOncePer` con ventana de 24 h por actor, destinatario y tipo (varios «me gusta» en un mismo perfil el mismo día se leen como un solo aviso, que es lo que son). `SocialFloodTest` cubre los cuatro gestos |

## Octogésima séptima pasada (2026-10-26, v2.176.0): qué queda de una cuenta en las campanas ajenas y cuánto crece la propia

Dos preguntas que dejaba la pasada anterior. Primera: cuando una cuenta se da de baja, ¿qué
rastro dejan sus gestos en los avisos de los demás? La baja (ADR 0018) borra los avisos
**recibidos** por la cuenta con su historial (`PersonalDataEraser`), y los avisos que emitió
quedan en la bandeja ajena bajo el nombre reservado de la lápida, igual que sus mensajes:
coherente con la decisión documentada, sin hallazgo. Segunda: ¿cuánto crece `notifications` por
cuenta? No había retención alguna.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-80 | BAJO | **La campana no olvidaba nunca.** Cada reacción, respuesta, mención y seguimiento dejaba una fila (y una revisión en `notifications_aud`) con nombre de usuario, título de hilo y extracto, para siempre: el crecimiento era lineal con la actividad de la cuenta y los datos sobrevivían a su utilidad (minimización). Las direcciones de acceso ya caducaban a los 90 días (`LoginIpMaintenance`) y las señales de bienestar revisadas a los 180. | corregido: `NotificationMaintenance` (04:20 diario) borra leídos > 90 días, descartados > 30 y cualquiera > 365, con sus revisiones, en SQL nativo como el borrado personal. `NotificationMaintenanceTest` (tres caducan, el leído de ayer queda, segundo paso en vacío) |

## Octogésima octava pasada (2026-10-26, v2.177.0): el buzón al que va todo

Revisión de lo que sale por correo y de a dónde va. Las cabeceras: los asuntos se componen con
el nombre del foro (configuración del equipo, 60 caracteres) y textos fijos; se comprobó sobre
`jakarta.mail-api` 2.1.3 que `MimeMessage.setSubject` pliega cualquier salto de línea como
continuación (`\r\n` → `\r\n ` ), con lo que un nombre de foro con saltos no inyecta cabeceras;
los destinatarios son direcciones validadas en el alta. El iCal de eventos escapa `;`, `,`,
`\` y saltos. Sin hallazgo en cabeceras. El hallazgo estaba en la propia dirección:

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-81 | MEDIO | **La dirección de correo de una cuenta no se podía cambiar.** Es a donde van el enlace de restablecimiento de contraseña, todos los recibos de seguridad (S-75) y el resumen semanal. Un buzón perdido (proveedor cerrado, correo de trabajo al dejarlo) dejaba la cuenta sin recuperación; un buzón comprometido o reasignado convertía a su nuevo dueño en dueño potencial de la cuenta sin que el miembro pudiera cortarlo. El equipo tampoco tenía herramienta. | corregido (ADR 0046): `POST /api/auth/change-email` con contraseña (muro de login) → enlace de 24 h al buzón nuevo atado al hash de la contraseña y a la dirección actual (muere si la contraseña cambia o si otro enlace movió la cuenta; un solo uso) → `POST /api/auth/change-email/confirm`. El buzón antiguo recibe dos recibos (pedido y hecho) antes de dejar de ser el de la cuenta. Dirección ya usada: misma `202`, nota a su dueño, sin enlace (S-18). 3 por cuenta y hora. Baja del resumen semanal al cambiar (el consentimiento era de la dirección). Sin relé: se aplica con la contraseña. `EmailChangeFlowTest` (3 casos: flujo completo con recibos y un solo uso, enlace muerto tras cambiar la contraseña + dirección ajena sin filtración, presupuesto horario) |

## Octogésima novena pasada (2026-10-26, v2.178.0): el rescate que faltaba

Cierre del hueco que dejaba S-81: quien perdía el buzón **y** la contraseña no tenía salida (no
podía entrar para pedir el cambio ni recibir el enlace de restablecimiento). Se revisó cómo lo
hace la consola con el segundo factor (ADR 0037) y se reutilizó el mismo contrato de confianza.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-82 | BAJO | **La administración no podía ayudar a mover una cuenta de buzón.** Tras S-81 el miembro podía cambiar su dirección con la contraseña, pero quien no tenía ni buzón ni contraseña seguía sin recuperación: el equipo solo podía desactivar el segundo factor, no apuntar la cuenta a un buzón que el titular controlara. | corregido: `PUT /api/admin/users/{u}/email` (ADMIN, `@StepUp`, nunca sobre una misma, `400` sin relé, `409` dirección ajena, 3 por cuenta y hora compartidos con el flujo propio). **El equipo no fija la dirección**: envía el mismo enlace de 24 h atado a la contraseña y a la dirección actual, y el buzón nuevo tiene que abrirlo; el antiguo recibe aviso («a petición tuya… si no lo pediste…»), la campana también, y el motivo queda en `CHANGE_EMAIL` (registro de moderación) y en la auditoría con direcciones enmascaradas. `EmailChangeFlowTest` (+1: 403 para un miembro, 400 sobre una misma, 409 dirección ocupada, flujo completo con recibos y confirmación sin sesión); `StaffPerimeterTest` cubre la ruta |

## Nonagésima pasada (2026-10-26, v2.179.0): el filtro de palabras también en el perfil

Revisión de todo texto que un miembro escribe y otros leen fuera de los mensajes del foro,
y de las escrituras periódicas que dispara la aplicación sola (presencia, sondeos).

**Revisado sin hallazgo.** Las escrituras automáticas del cliente están acotadas por diseño: el
latido de presencia se envía solo al cambiar de ruta (ningún temporizador) y es un `UPDATE` en
sitio sin revisión ni rastro; `last_seen` desde el filtro JWT se escribe como mucho cada
5 minutos; los sondeos de campana (30 s, parados con la pestaña oculta) y de sanciones (60 s)
son lecturas. No procede un presupuesto global de escrituras (decisión reconfirmada).

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-83 | MEDIO | **El filtro de palabras solo vigilaba los mensajes.** La biografía, la ubicación y la firma (`PUT /api/members/me`) y la sección de presencia (`POST /api/presence/ping`, texto libre de hasta 80 caracteres mostrado en el perfil como «viendo …») se guardaban sin pasar por `WordFilterService`: una palabra que el foro rechaza en una respuesta entraba por la firma, que se imprime bajo cada mensaje del autor, o por el perfil público. | corregido: `UserService.updateProfile` y `PresenceService.ping` aplican `refuseIfMatched` (mismo criterio que el muro: coincidencia ⇒ `400`, equipo exento, el intento cuenta en la regla); `PingRequest.section` queda además limitado a texto llano (`@Pattern`: letras, cifras, espacios y puntuación ligera), con lo que ni etiquetas ni URL llegan al perfil aunque el cliente esté manipulado. `WordFilterFlowTest` (+1) |

## Nonagésima primera pasada (2026-10-26, v2.180.0): el resto de los textos que otros leen

Continuación de S-83: inventario de cada campo de texto que escribe un miembro y leen los demás
fuera del cuerpo de los mensajes (`@Size` en todos los `*Request` del dominio de miembros).

**Revisado sin hallazgo.** Los textos del equipo (recursos, eventos, categorías, prefijos,
configuración del sitio, motivos de sanción) no pasan por el filtro porque el equipo está
exento por diseño. Los mensajes privados tampoco: solo los ven los participantes, que tienen
bloqueo y denuncia; filtrarlos sería leer correspondencia con reglas pensadas para el espacio
público (decisión: no). Las denuncias y las apelaciones solo las lee el equipo. Los nombres de
llave de acceso solo los ve su titular.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-84 | BAJO | **Etiquetas, encuestas y motivo de edición fuera del filtro.** Un miembro puede acuñar una etiqueta nueva (página pública `/etiquetas/{slug}`, nube de etiquetas y aviso a quienes la vigilan), la pregunta y las opciones de una encuesta se imprimen en el hilo, y el motivo de una edición se muestra bajo el mensaje; ninguno de los tres pasaba por `WordFilterService`. | corregido: `ThreadMetadata.attachTags` (creación y `PUT /threads/{id}/tags`), `PollService.create` y `PostService.edit` (`reason`) aplican `refuseIfMatched` con el mismo criterio que el muro (coincidencia ⇒ `400`, nada se crea, equipo exento). `WordFilterFlowTest` (+1: encuesta por pregunta y por opción, etiqueta al crear y al editar, motivo de edición; los casos limpios siguen pasando y la etiqueta nunca llega a `/api/tags`) |

## Nonagésima segunda pasada (2026-10-26, v2.181.0): la mensajería privada, por sus límites

Tras cerrar el inventario de textos, se revisó la mensajería privada desde el ángulo de los
límites y los atajos, no del filtro (que se dejó fuera a propósito en la pasada anterior).

**Revisado sin hallazgo.** `POST /api/conversations`: 1–5 destinatarios, sin repetidos ni una
misma, asunto 3–150, cuerpo ≤ 5000; cada destinatario pasa por el aislamiento
(`IsolationService.blocks`) y por su política de mensajes, que aplica antes el bloqueo (S-31) y
responde con la misma frase en ambos casos (no se distingue «te ignora» de «no acepta
mensajes»). No existe ruta para añadir participantes a una conversación abierta: la lista se
fija al crearla. La respuesta (`/messages`) exige seguir dentro (quien abandonó no vuelve) y
`requireStillWelcome` vuelve a mirar el bloqueo de cada participante que sigue en ella, con lo
que bloquear después de abrir la conversación también corta la vía. Las notificaciones y las
respuestas solo llegan a quienes no han abandonado. El presupuesto de 120 mensajes por hora y
cuenta (S-78) acota el volumen, y `WriteAccess.requireWritable` deja fuera a suspendidas y
silenciadas. Sin cambios.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| — | UX | El rechazo del filtro en un campo que no es el cuerpo («Tu mensaje contiene…») no decía dónde mirar. | `WordFilterService.refuseIfMatched(texto, autor, campo)`: la respuesta nombra el campo («…en la firma», «…en las etiquetas», «…en la encuesta», «…en el motivo de la edición», «…en la sección»), traducido por `MessageKey`. `WordFilterFlowTest` comprueba las cuatro frases |

## Nonagésima tercera pasada (2026-10-26, v2.182.0): exportación, baja y los avisos de npm

Dos frentes: la salida de los datos (exportación y baja de cuenta, ADR 0013 y 0018) y la
revisión periódica de avisos de dependencias (Maven y npm), que no se repetía desde el 25.

**Revisado sin hallazgo — exportación.** `GET /api/members/me/export`: `@StepUp`, un
presupuesto por cuenta y día, techo de 5000 filas por sección con marca de truncado,
`Cache-Control: no-store, private`, adjunto con nombre fechado y aviso por correo. De la
mensajería privada solo salen los mensajes propios (`findAllByAuthorForExport`): las palabras
de la otra parte son datos de la otra parte.

**Revisado sin hallazgo — baja.** `AccountErasureService.erase` deja la lápida y borra lo
personal: textos del perfil, fecha de nacimiento, género, última dirección, segundo factor,
sección de presencia, avatar (fichero y clave), señales de seguridad, diario de ánimo, push,
resúmenes, marcadores, vigilancias, seguimientos en ambos sentidos, ignorados,
notificaciones, trofeos, visitas, direcciones de acceso, preferencias, permisos delegados y
llaves de acceso (`PersonalDataEraser`, 14 tablas más sus `_aud`); cierra los flujos abiertos
(S-38). Los campos personales de `users` son `@NotAudited` (S-17), así que `users_aud` no
guarda copias. Entrar, restablecer contraseña o cambiar correo sobre una lápida responde como
si no existiera. Lo que queda (nombre reservado, correo, mensajes bajo el nombre, historial
de moderación) es lo que documenta ADR 0018 y no se toca sin preguntar.

**Avisos Maven.** GitHub Advisory Database sobre la pila fijada (Security 6.5.11,
Framework 6.2.19, Boot 3.5.16, Tomcat 10.1.61, Jackson 2.21.7, pgjdbc 42.7.14, Hibernate
6.6.53, Flyway 11.7.2, H2 2.3.232, Logback 1.5.34, Micrometer 1.15.12): solo los dos de
Spring MVC ya aceptados (XsltView y fragmentos SSE; no aplican, sin corrección en 6.2).

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-85 | BAJO | **`npm audit` había vuelto a acumular avisos en la cadena de compilación** (6: `body-parser` 2.3.0 alto —DoS por bytes de cola en un cuerpo comprimido, llega por `webpack-dev-server` → `express`—, `vite` 8.3.0 alto —`launch-editor` y `server.fs` del servidor de desarrollo—, `fast-uri`, `serialize-javascript`, `qs`). Ninguno se empaqueta ni corre en producción, pero el umbral `high` de `.deps-audit.json` habría hecho fallar `make deps-check` (y con él `make check`) en cuanto se ejecutara. | corregido: `npm audit fix` (sin `--force`: `body-parser` 2.4.0, `fast-uri` 3.1.9, `serialize-javascript` 7.1.4, `qs` 6.16.1) y un `overrides` de `vite` 8.3.5 en `package.json` porque `@angular/build` 22.2.4 lo fija en 8.3.0 exacto; `ng serve` arranca y sirve la aplicación con la versión forzada (comprobado). `npm audit` → 0 avisos en `apps/web-angular` y en `tools/ui-audit`; `make deps-check` ✔. La excepción de `braces` (GHSA-vfj7-8cjw-p6xm) ya no aparecía en el informe y se poda de la política, que queda sin excepciones npm |

## Nonagésima cuarta pasada (2026-10-26, v2.183.0): el avatar, de la subida a la entrega

Revisión de `AvatarStorageService` y `AvatarController` siguiendo el fichero desde el
navegador hasta el `<img>` de otro miembro.

**Revisado sin hallazgo.** Ni el `Content-Type` ni el nombre del fichero se creen: `ImageIO`
lee la cabecera real, el formato se compara con una lista cerrada (PNG, JPEG, GIF), el número
de píxeles se comprueba **antes** de decodificar (4.194.304) y el tamaño antes de leer
(1 MiB, más el techo multipart de 2 MiB); la imagen se vuelve a codificar como JPEG RGB sobre
blanco —fuera EXIF, perfiles, animación, canales alfa y cualquier carga oculta— bajo una clave
aleatoria en un directorio fuera del classpath; el fichero anterior se borra y, si la escritura
en base de datos falla, el nuevo también. La entrega (`GET /members/{u}/avatar`) fija
`image/jpeg`, `Content-Length` y una caché pública de 5 minutos con revalidación; `nosniff`
viene del filtro de cabeceras; sin avatar o sobre una lápida responde `404` sin distinguir.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-86 | BAJO | **La subida de avatar no tenía presupuesto.** Era la única escritura autenticada que gasta CPU antes de validar nada (decodificar hasta el techo de píxeles y recomprimir) y deja un fichero, y se podía repetir sin límite desde una sesión. | corregido: `PostingRateGuard.checkAvatar` —12 por cuenta y hora, contadas antes de tocar la imagen— con `429` y `Retry-After`. `AvatarFlowTest` (+1: 12 pasan, la 13.ª no, otra cuenta sí) |
| — | i18n | Los mensajes de los presupuestos (`PostingRateGuard`, exportación) no estaban en el diccionario del servidor: un cliente en inglés recibía el `429` en castellano. El escáner `serenity_i18n_map server-check` no veía `guard(…)` ni `new FloodingException(…)`. | corregido: 8 claves nuevas (492), el escáner reconoce ambas llamadas y su prueba lo cubre; `AvatarFlowTest` comprueba el `429` traducido con `Accept-Language: en` |

## Nonagésima quinta pasada (2026-10-26, v2.184.0): la tarjeta de miembro y la presencia, desde el navegador

Revisión del lado cliente de la tarjeta de miembro (`core/member-card.service`,
`shared/member-hover`) y del latido de presencia (`POST /api/presence/ping`), con capturas reales
a 360 px.

**Presencia, sin hallazgo.** La sección viaja como texto llano (`@Pattern` cerrado, 80
caracteres), pasa por el filtro de palabras como cualquier mensaje (S-83), se escribe con una
actualización en sitio que no deja revisión ni rastro de auditoría, y sale del perfil solo cuando
el miembro mantiene visible su presencia. La API de perfil decide cada bandera relativa al
espectador (`viewerFollows`, `followsYou`, `viewerCan*`), las sanciones solo las ve el propio
miembro o el equipo y `warningPoints` igual.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-87 | BAJO | **La caché de tarjetas sobrevivía a la sesión.** `MemberCardService` guarda cada perfil tres minutos en memoria de la pestaña. Ese perfil es *relativo a quien lo pidió*: «Te sigue», el estado del botón Seguir y —si lo pidió alguien del equipo— las chapas «Suspendido»/«Silenciado». Al cerrar sesión en un dispositivo compartido, quien entrase después (o navegase sin cuenta) en la misma pestaña y pasase por el mismo nombre durante esos tres minutos veía la tarjeta del anterior, sanciones incluidas. `AuthStore.sessionEpoch` existía para esto («stores reset on change») pero nadie lo consultaba. | corregido: cada entrada se sella con la época de sesión y una época distinta vacía la caché antes de responder; prueba `la caché no sobrevive a un cambio de sesión` |

## Nonagésima sexta pasada (2026-10-26, v2.185.0): el perímetro de «ignorar» y las cabeceras de caché

Recorrido de todas las puertas que cierra ignorar a un miembro (conversaciones, muro, comentarios,
campana, tarjeta) y de las cabeceras de caché de la API vista desde el navegador.

**Caché, sin hallazgo.** Toda respuesta autenticada sale con `Cache-Control: no-store`; las lecturas
públicas con `ETag` débil y `no-cache, no-store, must-revalidate`: nada relativo a un espectador puede
quedarse en una caché compartida. El latido de presencia ya se revisó en la pasada anterior.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-88 | BAJO | **Seguir era la única puerta que ignorar no cerraba.** Quien había sido ignorado podía seguir a la persona que le ignoraba: la campana ya callaba (S-31), pero su nombre aparecía en la lista pública de seguidores de esa persona y el seguimiento previo sobrevivía al «ignorar». En una comunidad de apoyo, «no puede interactuar contigo» (README) debe incluir no colgarse de tu perfil. | corregido: `FollowService.follow` responde `403` con el texto genérico «No puedes seguir a este miembro.» cuando la persona seguida ignora a quien sigue; `IgnoreService.ignore` retira el seguimiento que esa persona ya tuviera. `IgnoreReachFlowTest` ampliado (seguimiento previo desaparece, el nuevo se rehúsa, una tercera persona sí puede) |

## Nonagésima séptima pasada (2026-10-26, v2.186.0): las encuestas

Revisión de `PollService` (creación, voto, cierre, recuento) y de sus dos rutas bajo `/threads/{id}/poll`.

**Revisado sin hallazgo** en creación (pregunta 3–200, 2–10 opciones de ≤120 sin repetir, filtro de
palabras con la exención del equipo, S-84), en el voto doble (restricción única `(poll_id, user_id)`
y el `409` genérico del manejador para la carrera), en la suspensión (`SanctionWriteInterceptor`
cierra el voto con el resto de escrituras; el silencio no lo cierra, por regla) y en el cierre (autor
o equipo, con asiento en el diario cuando es el equipo).

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-89 | BAJO | **La encuesta no seguía la visibilidad de su hilo.** Un hilo cuya apertura espera en la cuarentena «no existe» para nadie salvo su autor y el equipo (`GET /threads/{id}` → `404`), pero `POST /threads/{id}/poll/vote` con un id adivinado lo alcanzaba: dejaba votar en contenido aún no publicado y devolvía pregunta, opciones y recuento. El borrado sí se comprobaba, aunque también para el equipo, que en la página sí lo ve. | corregido: `requireVisible` en voto y cierre con la misma regla que la página del hilo (borrado → `404` salvo equipo; en cuarentena → `404` salvo autor y equipo). `PollFlowTest` +1 (otra persona `404` en voto y cierre; la autora vota; el equipo ve el recuento) |

## Nonagésima octava pasada (2026-10-26, v2.186.1): calendario y recursos

Revisión de `event/*` (`/api/events`: lista por mes, ficha, `.ics`, alta/edición/baja) y de
`resource/*` (`/api/categories/{slug}/resources`), las dos superficies públicas de lectura con
escritura reservada al equipo.

**Revisado sin hallazgo.** Las escrituras exigen `isStaff()` en el servicio (`requireStaff`), así que
la apertura anónima de `/api/events/**` en `PublicRoutes` solo alcanza las lecturas; el borrado es
blando y `@SQLRestriction("deleted = false")` lo esconde en toda consulta (la ficha de un evento
borrado es `404` también por referencia directa); las fechas se validan (fin posterior al inicio,
ventana −1 día … +12 meses, tope de 500) y la lista pasa por `Pagination.limited`; el enlace de
reunión y el enlace externo del recurso aceptan solo `http(s)://` con anfitrión y la SPA los pinta
con `target="_blank" rel="noopener noreferrer"`, nunca los descarga el servidor (sin SSRF). El
`.ics` escapa `\ ; ,` y los saltos de línea (CR eliminado, LF → `\n`), pliega a 75 octetos y no
puede inyectar propiedades ajenas desde título, lugar o descripción; sale con `ETag` débil y
`Vary: Accept-Language` como el resto de lecturas públicas.

Sin tabla de hallazgos: no se abre identificador nuevo.

## Nonagésima novena pasada (2026-10-26, v2.187.0): exportación, baja y lo que sobrevive a la baja

Revisión de `export/*` (`GET /members/me/export`, ADR 0013) y de `user/{AccountDeletionService,
AccountErasureService, PersonalDataEraser}` (ADR 0018), siguiendo cada dato personal hasta el sitio
donde se queda.

**Revisado sin hallazgo** en la exportación (solo lo propio: mensajes privados por autor, marcadores
visibles, denuncias y apelaciones sin la nota del equipo, sin IPs ni push a propósito; tope 5000 por
sección, 3 descargas al día, `@StepUp`); en la petición de baja (contraseña y segundo factor,
`checkLogin` contra la fuerza bruta de la contraseña desde una sesión robada, cuentas del equipo
excluidas, correo al titular); en la cancelación (solo sesión: quedarse debe ser más fácil que irse);
y en la tumba (V15, sesiones revocadas, las 14 tablas personales y sus `_aud` en SQL nativo, señales
de bienestar, avatar). El cambio de correo pendiente vive en un token firmado, no en una tabla, así
que no deja dirección nueva por borrar.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-90 | BAJO | **El rastro guardaba para siempre la dirección del aviso de acceso nuevo.** S-55 (B-84) escribió `login_new_address` con la IP completa en `audit_log`, una tabla sin retención: la dirección sobrevivía a los 90 días de `user_login_ips` (S-17 dejó dicho que la retención debía alcanzar a las copias) y a la baja de la cuenta, que borra `last_ip` y el historial pero no el rastro. Quien revisa el rastro no necesita el host: necesita saber que hubo un acceso desde fuera y, como mucho, desde qué red. | corregido: el aviso anota la red (`ClientIp.network`: `/24` en IPv4, `/48` en IPv6, analizado a mano sin resolver nombres) y nunca la dirección; la dirección completa sigue llegando al titular por campana y correo, que sí caducan. `LoginIpMaintenance` reescribe cada hora las filas anteriores a v2.187.0 que pasen de 90 días («dirección caducada») con la misma ventana que el historial. `ClientIpTest` +1 (once formas de dirección), `NewAddressAlertTest` (el rastro lleva la red y no la dirección), `LoginIpMaintenanceTest` (nuevo: la vieja caduca, la reciente y la nueva redacción quedan, idempotente) |

## Centésima pasada (2026-10-26, v2.188.0): moderación, qué ve cada papel

Revisión de `moderation/*` (denuncias, apelaciones, sanción propia, notas de miembro, contexto,
cuentas relacionadas) siguiendo cada respuesta hasta el papel que la recibe.

**Revisado sin hallazgo** en la denuncia (exactamente un objetivo; un mensaje solo si quien denuncia
puede leerlo, `PostVisibility.require`; el muro es público; equipo y propios contenidos no se
denuncian; `409` por duplicado abierto; presupuesto de 10/h), en las puertas por permiso delegado
(`REPORTS`, `WARNINGS`, `BANS`, `AUDIT` con `PermissionService.require`), en las notas de miembro
(solo con `WARNINGS`, nunca en el perfil ni en la exportación del anotado) y en cuentas
relacionadas (`ADMIN`, sin IP cruda, solo tarjeta pública + conteo de accesos compartidos).

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-91 | MEDIO | **La puerta de sanción nombraba a quien sancionó y a quien revisa la apelación.** S-36 quitó el nombre del moderador de los avisos de sanción y veredicto para cortar la cadena de represalia, pero `GET /me/sanction` seguía devolviendo `issuedByUsername` y, como la apelación se asigna de oficio a quien sancionó, `appeal.assignedToUsername`; la SPA los imprimía a la persona suspendida («Emitida por @…», «La está mirando @…»). Una persona enfadada y expulsada tenía el nombre exacto al que dirigirse desde otra cuenta o fuera del foro. | corregido: `sanctionViewFor` responde `issuedByUsername` nulo y la apelación pasa por `AppealDto.forTheMember` (sin asignada); `POST /appeals` devuelve esa misma copia; la consola del equipo conserva ambos nombres. SPA: «Emitida por: El equipo de moderación» y «El equipo la tiene en su cola…». `Moderation2FlowTest` (la persona sancionada no ve nombres; el equipo sí) y `sanction-gate.component.spec` +1 (la puerta nunca imprime «Eva») |
| S-92 | BAJO | **La consulta de cuentas relacionadas no decía quién la hizo.** `related_accounts_checked` se anotaba con la cuenta consultada como actor y «El equipo consultó…» de detalle: la lectura más intrusiva de la consola (correlación por direcciones de acceso) no dejaba en el rastro qué administradora la ejecutó, y una consulta de una cuenta inexistente firmaba el rastro con un nombre arbitrario de la URL. | corregido: actor = administradora autenticada; detalle «Consultó posibles cuentas relacionadas de {cuenta}» (o «una cuenta inexistente»). `SessionIntegrityFlowTest` comprueba actor y detalle |

## Centésima primera pasada (2026-10-26, v2.189.0): mensajería privada

Revisión de `conversation/*`: apertura, lectura, respuesta, marcado de lectura y abandono, y qué
alcanza a una conversación ya abierta cuando cambia la relación entre sus personas.

**Revisado sin hallazgo** en la apertura (1–5 destinatarios únicos, sin una misma, sin cuentas
dadas de baja —`findByUsername` excluye la tumba—, política de mensajes privados e «ignorar» de la
destinataria, aislamiento, `WriteAccess` para silencio y suspensión), en la pertenencia
(`requireMembership` → `404` para quien no participa, también en lectura, marcado y abandono), en la
respuesta tras «ignorar» (S-31: una conversación abierta no es atajo) y en el tope de 200 mensajes
con `messageCount` real.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-93 | MEDIO | **Quien abandonaba una conversación seguía leyéndola.** «Abandonar» retiraba a la persona de la lista de participantes que ven las demás y le cerraba la escritura, pero `GET /conversations/{id}` seguía entregándole toda la historia, incluida la posterior a su marcha: las demás creían hablar sin ella (la SPA ya no la mostraba) mientras ella podía volver por la URL o el enlace de un aviso antiguo y leer todo. En una comunidad donde la gente se abre en privado, la expectativa de «se ha ido» tiene que cumplirse. | corregido: la lectura de quien abandonó se corta en `leftAt` (`findWindowNewestFirstUntil` y recuento acotado); la historia previa se conserva, como promete la SPA, cuyo diálogo ahora lo dice con precisión («lo dicho hasta ahora, no lo que se diga después»). `ConversationFlowTest` +1 (la que se fue ve 1 mensaje y `messageCount` 1; la que se queda, 2) |
| S-94 | BAJO | **El aislamiento no alcanzaba a las conversaciones ya abiertas.** El equipo aísla a una persona de otra («no puede interactuar con su perfil»: reacciones, gracias, muro, nuevas conversaciones), pero una conversación privada abierta antes del aislamiento seguía aceptando sus respuestas: la vía más directa quedaba fuera de la sanción. | corregido: `requireStillWelcome` rehúsa la respuesta con la misma frase genérica de «ignorar» cuando el equipo aisló a la autora de cualquier participante que siga dentro; el sentido es el de la sanción (la otra parte sí puede contestar). `ConversationFlowTest` +1 |

## Centésima segunda pasada (2026-10-26, v2.190.0): muro del perfil

Revisión de `profilepost/*`: escritura, edición, borrado, «me gusta» en publicaciones y comentarios,
menciones y qué alcanza al muro cuando cambia la relación entre sus personas.

**Revisado sin hallazgo** en la escritura (política «quién escribe en mi muro», aislamiento,
`WriteAccess`, filtro de palabras, presupuesto de 30/h, menciones hacia quien ignora descartadas
por `notify`), en el comentario (S-35: una frase genérica para aislamiento e «ignorar» de autora o
dueña), en la edición (solo autora o equipo, filtro de palabras, registro de moderación) y en la
lectura (muro público, borrados ocultos con sus comentarios, paginación acotada).

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-95 | MEDIO | **La dueña del perfil no podía retirar lo que otras personas escribían en su muro.** `DELETE /profile-posts/{id}` solo aceptaba a la autora o al equipo: ante una publicación hiriente en su propio perfil, la persona debía denunciar y esperar, o ignorar a la autora (que no borra lo ya escrito). En una comunidad de salud mental el perfil es el espacio más personal, y el control sobre él no puede depender de un tercero. | corregido: la dueña del muro puede borrar (no editar) cualquier publicación de su perfil; no se anota como moderación (no lo es), sí en `record_deleted`. SPA: «Eliminar» visible en el propio muro; «Editar» sigue siendo de la autora. `ProfilePostFlowTest` +1 (la dueña borra, no edita, el historial de la autora queda vacío); `profile.component.spec` +1 |
| S-96 | BAJO | **El «me gusta» del muro ignoraba «ignorar» y el aislamiento, y sonaba a quien no era.** Una persona ignorada por la dueña o aislada de la autora podía seguir dejando su nombre bajo las publicaciones («A X le gusta esto») y sonar la campana cada 24 h; además el aviso iba a la dueña del muro aunque las palabras fueran de otra persona (la autora no se enteraba, la dueña recibía «le gusta tu publicación» por algo que no escribió). | corregido: `requireMayLike` rehúsa (una misma frase) cuando la autora o la dueña ignoran a quien reacciona o el equipo la aisló de la autora; retirar un «me gusta» previo sigue permitido; el aviso va a la autora. Mismo guardián para los «me gusta» de comentarios. `ProfilePostFlowTest` +1 |

## Centésima tercera pasada (2026-10-26, v2.191.0): calendario, recursos y dispositivos push

Revisión de `event/*` y `resource/*` (contenido público que publica el equipo) y, de paso, del
registro de dispositivos push que quedó en cola desde S-76.

**Revisado sin hallazgo** en calendario y recursos: escritura, edición y borrado solo del equipo
(`requireStaff`), borrado lógico con `@SQLRestriction` (ni `GET /{ref}` ni la edición alcanzan lo
borrado), historial de revisiones con actor en `/admin/records` (Envers), enlaces de reunión y
externos limitados a `http(s)://` con host (nada de `javascript:`), tamaños acotados por
`@Size`, SPA con `rel="noopener noreferrer"`, ICS con escape RFC 5545 (`\`, `;`, `,`, saltos de
línea → `\n`, sin `\r`) y plegado a 75 octetos respetando UTF-8, tope de 500 eventos y 12 meses.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-97 | BAJO | **Los dispositivos push retirados no se olvidaban y registrarlos no tenía presupuesto.** El techo de 8 por cuenta (S-76) retiraba el más antiguo con borrado lógico, y la revocación hacía lo mismo: cada fila (endpoint del navegador, claves) seguía en `push_subscriptions` y `push_subscriptions_aud` para siempre. Un cliente con guion podía dejar un rastro sin límite de filas con un endpoint inventado por llamada, y una persona que desinstala y reinstala acumulaba identificadores de navegador que nadie volverá a leer (minimización). | corregido: `PostingRateGuard.checkPushSubscription` (20/h por cuenta, `429` con `Retry-After`); `NotificationMaintenance.pruneRetiredDevicesAt` borra a las 04:20 las filas retiradas o revocadas hace más de 30 días con sus revisiones, en SQL nativo como el resto de retenciones. `WebPushFlowTest` +1 (vigésimo primer registro → 429) y ampliación (la fila retirada desaparece con su historial; las vivas quedan; segundo paso en vacío) |

## Centésima cuarta pasada (2026-10-26, v2.191.1): exportación, baja de cuenta y búsqueda

Revisión de `export/*`, `user/AccountErasureService` + `PersonalDataEraser` y `search/*`: qué sale
en «Mis datos», qué queda tras la baja y qué puede aflorar por el buscador.

**Revisado sin hallazgo.** Exportación: `@StepUp`, 3 al día, `no-store`, `data_exported` en el
rastro y aviso `SECURITY` al titular; solo texto propio (mensajes privados, apelaciones y denuncias
sin lo ajeno), seguidos sí y seguidores no, direcciones de acceso y endpoints push fuera (ADR 0013).
Baja: las 24 tablas con clave a `users` se cotejaron una a una contra `eraseAllOf`; lo personal
(ánimo, push, resumen por correo, marcadores, seguimientos, seguidos/seguidores, ignorados, avisos,
trofeos, visitas, direcciones, preferencias, permisos, llaves de acceso, señales de apoyo, avatar
y textos del perfil, segundo factor) se borra con sus `_aud`; lo que queda es contenido bajo el
nombre reservado y expediente de moderación (ADR 0018), y el cambio de correo no deja filas
(ADR 0046). Reacciones, gracias, votos y «me gusta» de la cuenta siguen contándose (B-23): muestran
el mismo nombre que ya firma sus mensajes, sin dato nuevo. Búsqueda: el índice guarda términos y
la consulta se une a las tablas vivas con `deleted`, `quarantined` y `awaiting_review`; un hilo
retenido solo contiene su apertura en cuarentena porque `reply` rehúsa hasta el veredicto, y la
edición de una apertura con palabra retenida se rechaza en lugar de retenerse.

Endurecimiento sin hallazgo: la consulta de mensajes añade `t.awaiting_review = FALSE` (hoy
redundante por el invariante anterior; evita que una vía futura aflore un mensaje de un hilo que la
comunidad aún no puede leer).

## Centésima quinta pasada (2026-10-26, v2.192.0): diario de ánimo y señales de apoyo

Revisión de `mood/*` (el dato más íntimo de la aplicación) y `safety/*` (quién ve las señales,
qué se copia dónde y cuánto dura).

**Revisado sin hallazgo** en el diario: solo `/mood/me` y `/mood/today` del propio miembro
(`journalsAreStrictlyPrivate`), fuera de la tarjeta, del perfil, de la búsqueda y de los paneles
de administración (`RecordEntity` no lo lista), presente en «Mis datos» y borrado con la cuenta
junto a su `_aud`. En las señales: cola, resumen e historial por miembro tras `moderation.safety`,
léxico tras `moderation.automod`; el rastro de auditoría anota el hecho sin los términos; la
campana del equipo no reitera mientras haya una señal abierta; retención de 180 días para las
revisadas; borrado con la cuenta; equipo exento del cribado.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-98 | MEDIO | **Cada versión de la nota del diario quedaba en `mood_entries_aud`.** `MoodEntry` estaba auditada por completo: reescribir la nota de hoy (por ejemplo para quitar algo que la persona no quiere conservar) dejaba el texto anterior en la tabla de revisiones, que nadie lee y que solo desaparecía con la cuenta. Es el mismo patrón que S-17 en una tabla aún más sensible. | corregido: `mood` y `note` pasan a `@NotAudited`; la revisión conserva quién y cuándo. Las copias ya existentes en `mood_entries_aud.mood/note` solo se eliminan con una migración (V58, decisión del propietario, ver «Pendiente»). `MoodFlowTest` comprueba que las revisiones nuevas llevan la nota a `null` |
| S-99 | MEDIO | **El diario no se podía borrar sin borrar la cuenta.** `PUT /mood/today` sobrescribía hoy, pero ningún registro de días anteriores podía retirarse y la única vía para vaciar el diario era la baja completa. Para un dato de salud, poder borrarlo es parte de la minimización y del consentimiento. | corregido: `DELETE /mood/today` (hoy, idempotente) y `DELETE /mood` (todo, con `_aud`, por SQL nativo como la baja). Sin anotación en la auditoría a propósito. SPA: «Borrar el de hoy» y «Borrar todo el diario» (confirmación) en el widget. `MoodFlowTest` +1, `home.component.spec` +1 |
| S-100 | MEDIO | **La nota de la revisora de una señal de apoyo se copiaba al registro de moderación.** `review` escribía «Revisada: VEREDICTO — nota» (hasta 400 caracteres) en `moderation_log`, que se lee con `moderation.audit` —no con `moderation.safety`— y que no caduca: la valoración escrita sobre una persona en crisis salía del perímetro que la protege y sobrevivía a la retención de 180 días de la señal. | corregido: el registro de moderación guarda solo el veredicto; la nota vive en la señal. `SafetySignalFlowTest` comprueba que el registro no contiene la nota y la señal sí |

## Centésima sexta pasada (2026-10-26, v2.193.0): consola de administración (configuración, invitaciones, automoderación)

Revisión de `siteconfig/*`, `access/{AccessAdminController,InviteService,InviteCode}` y
`automod/WordFilterController`: quién abre y cierra la puerta del foro, y con qué garantías.

**Revisado sin hallazgo**: `GET /site` solo publica lo que la portada necesita (nombre, lema,
normas, modo, edad mínima, si hay correo y la dirección de contacto del ADR 0037); las tres
cadenas editables se pintan por interpolación (nunca `innerHTML`); `PUT /admin/site` exige
`admin.site` y reautenticación y audita el cambio de modo; los textos siguen la regla de parche
(S-49). Invitaciones: alfabeto de 31 símbolos en 12 posiciones (~59 bits) con `SecureRandom`,
el registro valida sin quemar, la revocación no toca códigos usados, cada paso queda en el
rastro. Rastro de auditoría: filtros exactos recortados a 60 caracteres, paginación `limited`,
exportación con reautenticación. Automoderación: patrones literales (nunca regex), permiso
`moderation.automod` en las cuatro rutas, ya revisada en S-83/S-84.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-101 | MEDIO | **Dos altas simultáneas podían entrar con la misma invitación de un solo uso.** `requireUsable` decidía sobre una instantánea y `consume` escribía `used_by` sin volver a mirar: en un foro privado, dos registros que llegaran a la vez con el mismo código pasaban los dos (y el segundo pisaba el nombre del primero en la fila). La invitación es la única puerta del modo privado. | corregido: `consume` relee la fila `FOR UPDATE` (`RowLocks`), la juzga de nuevo y, si ya se quemó, lanza 409 «acaba de usarse en otro registro», lo que deshace el alta del que pierde. `AccessFlowTest` reproduce la carrera con una instantánea caducada |
| S-102 | BAJO | **Un modo de acceso desconocido se guardaba como PUBLIC.** `update` reducía cualquier valor distinto de `PRIVATE` (p. ej. `private` o un error de un cliente) a `PUBLIC`, mientras el rastro de auditoría anotaba el valor pedido: una consola que quisiera cerrar el foro podía dejarlo abierto sin un error visible. | corregido: `@Pattern(PUBLIC|PRIVATE)` en la petición; `SiteConfigFlowTest` comprueba el 400 |
| S-103 | BAJO | **Acuñar una invitación no pedía reautenticación.** Cambiar el modo de acceso la exige (ADR 0044) pero crear un código —que en modo privado abre la misma puerta a una persona— no: una sesión de administración antigua en un equipo compartido podía fabricar entradas. | corregido: `@StepUp` en `POST /admin/invites` (lista y revocación sin cambio). `AccessFlowTest` comprueba el 403 `step-up-required` con un token viejo; la SPA ya repite la llamada tras el diálogo |

## Centésima séptima pasada (2026-10-26, v2.194.0): exportación, grafo social, ajustes y presencia

Revisión de `export/*` (qué sale en «Mis datos» tras S-98/S-99), `user/{FollowService,SettingsService}`
y `presence/*`.

**Revisado sin hallazgo**: la exportación sigue sin direcciones, suscripciones push, notas del
equipo ni señales; cada sección con tope de 5000 y marca de truncado; 3 por día, reautenticación,
`no-store` y aviso al titular; el diario sale completo (ahora sin versiones, S-98). Seguir: no a
uno mismo, 409 si ya se sigue (y restricción única `uq_follows_pair` detrás), rechazo genérico si
la otra persona ignora (S-88), presupuesto social, campana `notifyOnce`; ignorar rompe el seguimiento
existente. Ajustes: políticas, estilo de portada e idioma por `@Pattern`, pausa de 0 a 30 días;
el que ignora cierra mensajes y muro digan lo que digan las políticas. Presencia: ventana de 15 min,
300 filas como máximo, visibilidad por ajuste, sección pasada por el filtro de palabras (S-83) y
actualizada sin abrir revisión, `limit` acotado como una página.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-104 | MEDIO | **Las listas de seguidores y seguidos se servían enteras.** `GET /members/{u}/followers` y `/following` eran las únicas lecturas públicas sin paginar: un miembro con muchos seguidores convertía cada visita a su perfil (que pedía la lista completa para enseñar nueve avatares) y cada petición anónima en una lectura de toda su tabla con las tarjetas y los ajustes de todos. La regla de la casa es que toda lectura pública pasa por `Pagination.limited`. | corregido: las dos rutas devuelven páginas (`size` ≤ 100, 20 por defecto, lo más reciente primero, consulta de recuento aparte); la exportación usa el mismo tope de sección; la vista previa pide nueve y el diálogo del perfil carga de 40 en 40 con «Mostrar más». `MemberDirectoryFlowTest` cubre orden, páginas y el recorte de `size`; `ListingQueryBudgetTest` admite la consulta de recuento |

## Centésima octava pasada (2026-10-26, v2.195.0): notificaciones, Web Push y correo

Revisión de `notification/*` (qué texto sale por SSE y por Web Push para cada tipo, qué guarda la
fila y su `_aud`, qué ve la auditoría de registros) y `mail/*` (resumen semanal, recibos, baja).

**Revisado sin hallazgo**: la entrega push corre tras el `commit`, con cola acotada (256) y dos
hilos, cifrado RFC 8291 de extremo a extremo (el proveedor no lee el cuerpo), 404/410 retiran la
suscripción; la pausa de bienestar retiene lo social; `notifications_aud` se purga con las filas
(90/30/365 d); el resumen semanal solo lleva títulos públicos de hilos visibles (ni borrados ni en
revisión), nunca extractos ni mensajes privados, con baja de un clic firmada (`List-Unsubscribe`
+ `One-Click`); el correo de recibo de cambios de credenciales no incluye direcciones IP completas
(S-90).

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-105 | BAJO | **La auditoría de registros nombraba la conversación privada de una notificación descartada.** La sección «Notificaciones» resumía cada fila como `tipo — thread_title`; en las de tipo `MESSAGE` esa columna guarda el título de la conversación privada, que solo sus participantes conocen (la sección «Mensajes privados» ya dejaba el cuerpo fuera a propósito). | corregido: el resumen de una `MESSAGE` dice «conversación privada». `RecordAuditSectionTest` descarta la notificación de un mensaje y comprueba que ni la lista ni la ficha nombran la conversación |
| S-106 | MEDIO | **El Web Push repetía en la pantalla de bloqueo lo que escribió otra persona.** El cuerpo del push era el texto de la notificación: el extracto de 90 caracteres de un mensaje privado («{0} te ha escrito: …»), el de una publicación en el perfil, el motivo de un aviso o una suspensión, la señal de apoyo del equipo. Un móvil lo muestra a quien mire —en un foro de salud mental, a menudo a quien menos conviene— y lo guarda en el centro de notificaciones fuera de la sesión. | corregido: `NotificationType.isDiscreetOnDevices()`; los tipos sociales de nombres y títulos públicos viajan igual; mensaje privado, publicación y comentario en perfil dicen solo quién y qué; el resto «Tienes una notificación nueva.». SSE (dentro de la sesión) y campana sin cambio. `DiscreetPushFlowTest` (+2) |

## Centésima novena pasada (2026-10-26, v2.196.0): búsqueda, encuestas y etiquetas

Revisión de `search/*` tras S-104, `poll/*` y `tag/*`.

**Revisado sin hallazgo**: la búsqueda limita 200 caracteres y 12 términos, 10 resultados por
sección, excluye hilos borrados y en revisión y mensajes en cuarentena (índice y «todo lo de un
miembro»), trata `%`/`_` literalmente, ignora cuentas borradas y no confirmadas, respeta la
cobertura de contenido sensible en la SPA; `reindex` con `admin.site` y auditoría; detrás, el
`limit_req` de nginx (30 r/s por dirección). Encuestas: 2–10 opciones de ≤120 caracteres sin
repetidos, filtro de palabras, visibilidad del hilo (S-89), recuento agrupado sin nombres de
votantes, cierre por autor o equipo con registro. Etiquetas: nube y sugerencias con `firstRows`,
hilos por etiqueta paginados, 5 por hilo, renombrar/alias/fusionar solo equipo con auditoría,
campana de vigilantes acotada a 200 por hilo.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-107 | BAJO | **Un miembro podía vigilar etiquetas sin límite.** `POST /tags/{slug}/watch` no tenía tope ni presupuesto: la lista se lee entera para la barra lateral, «Mis datos» y cada resumen semanal (`IN (…)` con todos los ids), así que una cuenta podía hacer crecer gratis el coste de su propio digest y de cada recarga. | corregido: máximo 100 etiquetas vigiladas por miembro (400 con el motivo; repetir una ya vigilada sigue siendo idempotente); la página de la etiqueta muestra ese motivo. `TagWatchFlowTest` (+1) |

## Centésima décima pasada (2026-10-26, v2.197.0): calendario, recursos y vigilancia de hilos

Revisión de `event/*` (agenda, iCal público), `resource/*` (páginas de recursos por foro) y
`watch/*` (vigilancia de hilos, tras S-107).

**Revisado sin hallazgo**: las dos superficies escriben solo con `isStaff()` (sin entrada en el
catálogo de permisos, como etiquetas), validan `http(s)://` en los enlaces (un `javascript:`
responde 400, y la SPA además enlaza con `rel="noopener noreferrer"`), pintan descripción y cuerpo
como texto plano, borran de forma lógica con `@SQLRestriction` y conservan revisiones Envers; el
iCal escapa `; , \n`, pliega a 75 octetos respetando UTF-8, acota a 500 eventos en 12 meses y no
lleva nada que la agenda pública no enseñe; mes/año acotados por `@Min/@Max`. Vigilancia de hilos:
el listado es paginado, el resumen semanal lee 100 vigilancias como mucho y la exportación va con
tope de sección, así que el número de hilos vigilados no necesita el techo de S-107.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-108 | BAJO | **Publicar, editar o retirar un evento o un recurso no dejaba rastro consultable.** Son escrituras del equipo que ven todos los visitantes (y el iCal suscrito), pero no pasaban ni por `audit_log` ni por `moderation_log`; solo quedaban revisiones Envers en tablas que ningún panel lista (`RecordEntity` no las incluye). Una entrada maliciosa o un enlace de reunión cambiado no se podían atribuir sin consultar la base de datos. | corregido: `event_published`/`event_updated`/`event_deleted` y `resource_published`/`resource_updated`/`resource_deleted` en el registro de seguridad con referencia y título (sin descripción ni enlaces); etiquetas en la consola y paridad i18n. `CommunityEventFlowTest` y `ForumResourceFlowTest` comprueban el rastro y que la descripción no viaja |

## Centésima undécima pasada (2026-10-27, v2.198.0): estructura de foros, denuncias y notas del equipo

Revisión de `category/*` (grupos y foros), el circuito de denuncias (`/reports`, lote, veredictos,
aviso al denunciante), las notas privadas sobre miembros, el expediente (`/context`), el historial y
el registro de moderación.

**Revisado sin hallazgo**: estructura solo para administradores y con entrada en `moderation_log`;
`slug` saneado a `[a-z0-9-]` y único; denuncias con exactamente un contenido, sin denunciar al equipo
ni a uno mismo, sin duplicados abiertos, presupuesto de 10/h y «lo que no puedes leer no lo puedes
denunciar» (mensajes en cuarentena); veredicto al denunciante firmado por el equipo, nunca por quien
lo tecleó (S-36); notas con borrado lógico solo por su autor o un administrador y rastro en ambos
registros; registro filtrado por igualdad exacta, sin `LIKE`; historial por miembro acotado a 20.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-109 | BAJO | **Tres pestañas de la consola se servían enteras.** `GET /moderation/warnings`, `GET /moderation/isolations` y `GET /moderation/quarantine` devolvían todas las filas de la tabla en una sola respuesta. Las dos primeras crecen con la vida del foro; la cola de cuarentena la alimenta cualquiera que registre cuentas: una oleada de cuentas nuevas con sus primeros mensajes retenidos convertía la pestaña (contenido más tarjeta del autor por fila) en una respuesta de tamaño arbitrario para el equipo que tenía que atenderla. | corregido: `Pagination.STAFF_LIST_LIMIT = 200` (más recientes para avisos y aislamientos; más antiguos para la cola, que se vacía en orden); el contador del panel sigue siendo el total y la pestaña avisa de que muestra los más antiguos. `StaffListCapsTest` |

## Centésima duodécima pasada (2026-10-27, v2.199.0): conversaciones privadas, presencia y configuración del sitio

Segunda vuelta por `conversation/*` (tras S-93/S-94), `presence/*` y `siteconfig/*`.

**Revisado sin hallazgo**: destinatarios únicos, nunca uno mismo, 1–5, cada uno con su política de
mensajes privados y sin aislamiento; respuesta rechazada si alguien que sigue dentro ignora al autor
o el equipo los aisló; lectura solo para participantes y congelada en `leftAt`; historial acotado a
200 mensajes por lectura; cuentas borradas invisibles para `requireUser` (lápida con
`@SQLRestriction`). Presencia: sección en texto llano por `@Pattern`, filtro de palabras, visible
solo si el miembro muestra su conexión, 300 filas leídas como mucho y `limit` recortado. Sitio:
`PUT /admin/site` con permiso `SITE`, `@StepUp`, `accessMode` por `@Pattern`, normas pintadas como
texto plano y cambios de modo de acceso en el registro de seguridad.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-110 | MEDIO | **Abrir conversaciones nuevas compartía presupuesto con responderlas.** `POST /conversations` solo pasaba por los 120 mensajes por hora; una cuenta recién creada podía iniciar 120 conversaciones por hora con hasta cinco destinatarios cada una: hasta 600 campanas —y móviles— por hora de miembros que nunca eligieron hablar con ella, en un foro donde quien las recibe puede estar en un mal momento. La política de mensajes y el «ignorar» solo actúan después del primer aviso. | corregido: `PostingRateGuard.checkConversation` (10 conversaciones nuevas por cuenta y hora, además del presupuesto de mensajes; `429` con `Retry-After`); las respuestas a conversaciones ya abiertas no cambian. `ConversationBudgetFlowTest` (10 pasan, la 11.ª no, la respuesta sigue) |

## Centésima decimotercera pasada (2026-10-27, v2.200.0): señales de apoyo, exportación, diario de ánimo e ignorados

Revisión de `safety/*` (criba léxica, cola, revisión, léxico administrable, retención), `export/*`
tras los códigos nuevos S-108…S-110, `mood/*` segunda vuelta e `ignore/*`.

**Revisado sin hallazgo**: la cola y la revisión exigen el permiso `SAFETY` y el léxico `AUTOMOD`;
el equipo queda exento de la criba; una señal HIGH avisa al equipo una sola vez mientras otra del
mismo miembro espera; el registro de seguridad guarda el hecho sin los términos; historial por
miembro acotado a 20; la denuncia «me preocupa esta persona» abre señal HIGH con la nota del
denunciante truncada a 400; aperturas de hilo, respuestas, ediciones de mensajes y muro cribados.
Exportación: los códigos nuevos son acciones del equipo y no entran en el archivo; secciones con tope
y marca de truncado. Diario: 1–5, nota de 500, una entrada por día, borrado propio (S-99), nunca
auditado (S-98).

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-111 | MEDIO | **Editar una publicación del muro esquivaba el léxico de apoyo.** `PUT /profile-posts/{ref}` pasaba el texto nuevo por el filtro de palabras pero no por la criba de señales, a diferencia de la edición de un mensaje de hilo (`PostService`). Una publicación tranquila convertida después en una petición de ayuda no abría señal ni ofrecía al autor la tarjeta de recursos: justo la vía que usa quien escribe algo y lo reescribe al rato. | corregido: `screenWallPost` en la edición; la tarjeta solo se ofrece cuando edita el autor (nunca a un editor del equipo); una señal abierta del mismo texto no se duplica. `SafetySignalFlowTest` (edición tranquila → petición de ayuda abre señal y ofrece apoyo) |
| S-112 | BAJO | **La lista de ignorados no tenía techo.** Se lee entera en cada página que pinta el miembro (`ignoredIdsOf`) y viaja en la exportación; el gesto no tenía presupuesto ni límite, y era la última colección por miembro sin tope tras S-107 (etiquetas) y las claves de acceso. | corregido: `IgnoreService.MAX_IGNORED_MEMBERS = 500`, `400` con mensaje; dejar de ignorar libera sitio. `IgnoreFlowTest` (+1) |

## Centésima decimocuarta pasada (2026-10-27, v2.201.0): RSS, estadísticas, trofeos y prefijos

Revisión de `feed/*` (RSS público), `stats/*` (totales del lateral), `trophy/*` (catálogo y
concesión) y `prefix/*`.

**Revisado sin hallazgo**: el RSS lista solo hilos visibles (`deleted = false`,
`awaitingReview = false`), 20 como mucho, con escapado XML y sin citar un primer mensaje retenido;
los totales se calculan sobre miembros confirmados y contenido visible y una cuenta pendiente o
borrada no aparece como «último miembro»; los trofeos se conceden con la fila del autor bloqueada
(ADR 0045) y `uq_user_trophy` impide duplicados; catálogos de trofeos, títulos y prefijos son
lecturas de tablas pequeñas sin entrada del cliente. `GET /stats` cuesta tres `count(*)` por
visita anónima: aceptable al tamaño previsto, anotado como B-147 (instantánea de 60 s) por si
crece.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-113 | BAJO | **El RSS citaba mensajes marcados como contenido sensible.** La web cubre esos mensajes en el hilo, en la búsqueda y en «Novedades» hasta que quien lee decide abrirlos; el canal público entregaba los primeros 280 caracteres a cualquier lector de RSS (y a los agregadores que los republican) sin el aviso que el autor puso. | corregido: la descripción conserva el aviso («Su autor marcó el mensaje como contenido sensible…», es/en) en lugar del extracto; título y enlace se mantienen. `RssFeedFlowTest` (hilo sensible: aparece, sin su texto) |

## Centésima decimoquinta pasada (2026-10-27, v2.202.0): menciones, historial de ediciones y flujo en vivo

Revisión de `mention/*`, `edithistory/*` y tercera vuelta por `notification/*` (tickets SSE,
pestañas, mantenimiento).

**Revisado sin hallazgo**: las menciones respetan el «ignorar» y la preferencia de la cuenta, y
nunca avisan al propio autor; el historial de ediciones solo lo leen el autor y el equipo, y un
mensaje inexistente responde lista vacía (sin sondeo de ids); tickets SSE de 60 s, 8 pendientes y
8 pestañas por cuenta, cierre al revocar sesiones (S-37); purgas de notificaciones por antigüedad.

| ID | Severidad | Hallazgo | Estado |
|---|---|---|---|
| S-114 | MEDIO | **Un mensaje podía mencionar a cientos de miembros.** `MentionService` avisaba a todos los `@nombre` válidos del texto: en 20.000 caracteres caben más de mil, y con 60 respuestas por hora una sola cuenta podía hacer sonar decenas de miles de campanas —y móviles— por hora de miembros que no pidieron nada. La respuesta y el muro ya pasaban por presupuesto, pero el abanico de cada mensaje no tenía techo. | corregido: `MAX_MENTIONS_PER_MESSAGE = 10` (los diez primeros nombres distintos en orden de aparición; el resto queda como texto). `NotificationFlowTest` (doce citados: diez avisados, dos no) |
| S-115 | MEDIO | **Restaurar una revisión esquivaba todo lo que una edición comprueba.** `POST /posts/{id}/edit-history/{rev}/restore` escribía el texto antiguo directamente: sin filtro de palabras ni retención en cuarentena (S-84), sin léxico de apoyo, sin `WriteAccess` (una cuenta en silencio o suspendida podía seguir cambiando sus mensajes) y, sobre todo, deshacía la corrección que el equipo hubiera hecho —un texto retirado por el equipo volvía con un clic del autor—. | corregido: la restauración pasa por `PostService.edit` con el motivo «Restauración de una edición anterior»; `EditHistoryService.revisionContent` solo autoriza y entrega el texto. `EditHistoryFlowTest` (restauración bloqueada por un filtro `BLOCK` → `400`; miembro en silencio → `403`) |

## Pendiente que deja esta auditoría

| Id | Qué | Dónde |
| --- | --- | --- |
| S-98 | Migración **V58** (pendiente de decisión del propietario): `ALTER TABLE mood_entries_aud DROP COLUMN mood, DROP COLUMN note` para retirar las copias de notas anteriores a v2.192.0, como hizo V55 con `users_aud`. Hasta entonces esas copias solo se van con la cuenta o con `DELETE /mood` | `db/migration`, ADR 0034 |
| B-38 | Spring Boot 4.x (salto mayor, una ronda propia) — fase 0 en v2.116.0: `docs/BOOT4-MIGRACION.md`, ADR 0029, `make boot4-readiness` | BACKLOG, ROADMAP |
| — | Que el propietario lance `deps-cache.yml` (paquete offline con 3.5.16 y `dependencies.txt`) y `ci.yml` (compilación y suites con las versiones nuevas) | operación |
| — | Revisión de la excepción Maven antes del 2027-03-31 | `.deps-audit.json` |
| S-18 | Despliegues **sin** remitente siguen respondiendo 409 al correo repetido: configurar `serenity.mail.host` activa la respuesta uniforme (ADR 0035) | README, `deploy/` |
| S-19 | Un proxy o CDN delante de nginx escribe su propio registro: aplicarle el mismo criterio (sin cadena de consulta ni `Referer`). El de nginx está ensayado: `make nginx-check NGINX_SMOKE_PORT=…` comprueba que ni el token ni `?q=` llegan al `access.log` (v2.127.0) | operación |
| — | El restablecimiento de contraseña por correo (ADR 0036, v2.126.0) hereda S-19 y S-20: enlace de un solo uso atado al hash, respuesta uniforme con envío en hilo aparte, sin sesión al confirmar; revisar al cambiar el TTL o el presupuesto por cuenta | `PasswordResetService` |
| S-23 | El techo de 2 MiB y `client_max_body_size 2m` de nginx deben moverse juntos si alguna vez cambia uno | `application.yml`, `deploy/nginx` |
| S-27 | BAJO: bajo `/api/admin/**` y `/api/moderation/**` una ruta mapeada con otro método responde `405` (y una inexistente `404`) también a un miembro, porque el `DispatcherServlet` resuelve el método antes de los interceptores; permite enumerar verbos, no contenido. Verificado en vivo (`GET /api/admin/site` → 405; `PUT` → 403 antes de validar). Igualarlo exigiría un `AuthorizationManager` que consulte los permisos delegados | `StaffConsoleInterceptor` |
| S-13/S-14 | `nginx -t` **hecho** (v2.127.0, `make nginx-check`, en `make check` y en la CI) y el límite estrecho ensayado en vivo (429 tras la ráfaga de 10); queda `docker compose config` en un host con Docker y ajustar `limit_req` si el tráfico real lo pide | operación |
