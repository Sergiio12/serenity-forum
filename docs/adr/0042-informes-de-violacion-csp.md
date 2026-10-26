# ADR 0042 — Informes de violación de la CSP en la propia API

**Estado:** aceptada · **Fecha:** 2026-10-25 · **Versión:** 2.151.0

## Contexto

Con la CSP estricta (S-04) y Trusted Types (S-50, ADR 0041) el navegador detiene un XSS,
pero esa detención ocurría en silencio: la violación solo se veía en la consola de quien la
sufría. El equipo no sabía si alguien estaba probando una inyección en producción ni si un
despliegue había roto la propia política (un *chunk* nuevo, un `bypass` colado, una
extensión del navegador escribiendo HTML). Ya existe un canal de incidentes técnicos
(`TechIncidentRecorder` → `TechSignalEmitter`, `docs/TECHNICAL-AUDIT.md`) y un limitador de
tasa por IP (`RateLimiter`), y el foro no tiene terceros a los que mandar telemetría.

## Decisión

1. **`POST /api/csp-report`**, anónimo, en `PublicRoutes.PUBLIC_ANY` y en las rutas abiertas
   del modo privado (un visitante sin sesión también sufre violaciones). Acepta los dos
   formatos que emiten los navegadores: el clásico de `report-uri`
   (`application/csp-report`, objeto `csp-report` con claves con guion) y el de la Reporting
   API (`application/reports+json`, lista de `{type, url, body}` con claves en *camelCase*).
2. Responde **siempre 204** a un cuerpo legible o ilegible: el navegador no reintenta y un
   atacante no aprende nada del formato esperado. Las únicas excepciones son **413** por
   encima de 2 KiB (un informe real ocupa unos cientos de bytes) y **429** a partir de 30
   informes por hora y por IP, con `Retry-After`. Un lote trae como mucho 5 informes.
3. Cada informe se reduce a su esencia antes de registrarse: directiva efectiva, URI
   bloqueada, documento, archivo y línea de origen, disposición y agente de usuario; a las
   URL se les quita **cadena de consulta y fragmento** (podrían llevar un token o una
   búsqueda) y a cada campo los caracteres de control, con un tope de 200 caracteres. Sale
   como `WARN` en el registro y como incidente `WARN` de origen `csp` por el canal técnico.
   No se guarda en base de datos ni se liga a una cuenta: es una señal de seguridad, no un
   dato personal.
4. nginx añade **`report-uri /api/csp-report`** a la CSP (no `report-to`): es relativa al
   origen, inmediata y la entienden todos los navegadores con CSP. `Reporting-Endpoints`
   exige una URL que Chromium resuelve de otra forma y, cuando ambas directivas están
   presentes, Chromium **ignora `report-uri`**; un fallo en la nueva ruta dejaría de avisar
   en silencio. Se migrará cuando se pueda verificar en vivo con el dominio real.
5. `make ui-csp` sigue siendo la prueba de la política; la ruta nueva tiene prueba propia
   (`CspReportControllerTest`) y se ha comprobado de extremo a extremo con Chromium:
   un `script.textContent` provocado contra el build de producción llega como
   `require-trusted-types-for ← trusted-types-sink` con documento y origen.

## Alternativas descartadas

- **Servicio externo de informes** (report-uri.com y similares): mandaría a un tercero la
  URL de cada página en la que falla la política —y con ella la actividad de quien la
  visita—; contradice la minimización de datos del foro y añade una dependencia.
- **Guardar los informes en base de datos** con panel propio: una entrada anónima sin
  autenticación no debe poder escribir filas; el registro y el canal técnico (que ya
  deduplica y limita por su cuenta) bastan para detectar un ataque o una regresión. Si el
  volumen lo pidiera, se agregarían como métrica (`serenity_csp_reports_total{directive}`),
  no como tabla.
- **`Content-Security-Policy-Report-Only` paralela** para ensayar cambios de política:
  útil en migraciones grandes, pero hoy la política se prueba antes de publicar con
  `ui-csp` sobre 45 rutas; añadir una segunda cabecera duplicaría los informes.

## Consecuencias

- El equipo ve en el registro (y en el servicio de auditoría técnica si está configurado) el
  primer intento de inyección o la primera regresión de la política, con el bloque y la
  página afectados, sin datos de la persona que lo sufrió.
- Un punto de entrada anónimo más, acotado: 2 KiB, 30/h por IP, sin escritura en base de
  datos, sin eco del cuerpo. Está en `docs/API.md` y en la superficie pública que cruza
  `make api-surface`.
- Si alguna vez se despliega una segunda CSP (por ejemplo, la de la API, `default-src
  'none'`) con informes, usará la misma ruta.
