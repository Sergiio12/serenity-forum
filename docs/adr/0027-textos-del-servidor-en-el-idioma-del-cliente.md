# ADR 0027 — Textos del servidor en el idioma del cliente: plantillas con marcadores, `Accept-Language` y el mismo diccionario plano

**Estado:** aceptada · **Fecha:** 2026-10-14 · **Versión:** 2.114.0

## Contexto

Con la interfaz completa en inglés (ADR 0026, B-42/B-44: 62/62 plantillas, 1917 claves), lo
que seguía llegando en español a una pantalla inglesa era **lo que escribe el servidor**:
el `detail` de las respuestas RFC 7807 («Ya sigues a ana.», «Hilo no encontrado: 42»), los
mensajes de validación de los cuerpos (`@Size(message = "el asunto debe tener entre 3 y
150 caracteres")`), los errores de enlace de Spring («Falta el parámetro obligatorio
'username'.») y las respuestas de los filtros de seguridad que contestan antes de llegar a
MVC («No autenticado.», «Este foro es privado: inicia sesión para entrar.»). La SPA antepone
su propio texto a muchos errores, pero no a todos: los de negocio con dato («{usuario} no
acepta conversaciones privadas.») se muestran tal cual.

El inventario encontró **~300 textos en 94 ficheros**: la mayoría literales constantes
pasados a `new BadRequestException("…")` y compañía, 79 `message = "…"` de validación, una
veintena de **concatenaciones con dato** (`"Ya sigues a " + followed.getUsername() + "."`)
—intraducibles tal cual porque la clave sería distinta en cada petición— y algunas
constantes plegadas por el compilador (`AgePolicy.UNDERAGE_MESSAGE` lleva `MINIMUM_AGE`
dentro).

Las restricciones de siempre: sin dependencias nuevas (R27), sin romper las 499 pruebas de
la API (muchas afirman sobre el `detail` español exacto), sin tocar el contrato HTTP (mismo
documento, mismo `status`, misma forma) y con una puerta que impida que un texto nuevo
quede sin traducción o vuelva a concatenarse.

Se consideraron tres caminos:

1. **`MessageSource` de Spring con `messages_en.properties` y claves técnicas**
   (`follow.already`). Es la vía oficial, pero obliga a inventar 300 nombres, a tocar
   todos los `new XException(...)` para que lleven código en vez de texto, y a reescribir
   decenas de pruebas; además `MessageFormat` interpreta comillas simples y agrupa miles
   («1.234 bytes»), dos trampas conocidas con texto libre dentro.
2. **Traducir en el cliente**: la SPA aplica su diccionario al `detail` recibido. Falla en
   cuanto el texto lleva un dato (la clave ya no coincide) y deja fuera a cualquier cliente
   que no sea la SPA (`curl`, lectores RSS, integraciones).
3. **El mismo contrato que la SPA, en el servidor**: el texto español sigue siendo la
   clave, el diccionario inglés es un JSON plano en el *classpath*, y lo que lleva dato se
   escribe como **plantilla con marcadores posicionales** (`"Ya sigues a {0}."`, args)
   para que la clave sea estable y el dato se rellene después de la búsqueda.

## Decisión

Se adopta la tercera vía:

1. **`ApiException(status, template, Object... args)`**. La excepción guarda la plantilla y
   los argumentos por separado y expone `getTemplate()`/`getArgs()`; `getMessage()` sigue
   siendo el español relleno, así los *logs* y las pruebas existentes no cambian. Las
   subclases (`BadRequest`, `Conflict`, `Forbidden`) añaden el constructor *varargs*;
   `NotFoundException` conserva `(recurso, id)` —que ahora produce la plantilla
   `"{0} no encontrado: {1}"` con el recurso envuelto en `MessageKey`— y ofrece
   `NotFoundException.of(template, args)` para el resto, porque un constructor *varargs*
   habría capturado `new NotFoundException("Usuario", id)`.
2. **`common/i18n/ServerMessages`** (componente): carga `classpath:i18n/en.json` al
   arrancar (Jackson, falla rápido si falta o está mal), `translate(template, locale,
   args)` busca la plantilla en el diccionario del idioma —español o idioma sin
   diccionario → la plantilla tal cual— y rellena `{n}` con `Interpolation.fill`, propia
   y deliberadamente no `MessageFormat`: los argumentos llegan intactos (apóstrofos,
   llaves, números sin separador), `null` se pinta vacío y un marcador sin valor queda
   visible en vez de fallar. Un argumento envuelto en **`MessageKey`** es un sustantivo
   traducible («Usuario» → «User») y pasa también por el diccionario; un `String` llano
   nunca (un miembro llamado «Usuario» sigue siendo «Usuario»).
3. **El idioma lo decide `Accept-Language`**, con `AcceptHeaderLocaleResolver` (`I18nConfig`:
   soportados `es` y `en`, por defecto `es`): `RestExceptionHandler.build(status, template,
   args)` traduce con `LocaleContextHolder`; los **filtros** que responden antes del
   `DispatcherServlet` (`SecurityRejectionHandler`, `PrivateModeFilter`) usan
   `ServerMessages.localeOf(request)`, que lee la cabecera y **no** `request.getLocale()`
   a secas, porque sin cabecera el *servlet* devuelve la `Locale` de la JVM —la del
   anfitrión— y un `curl` sin cabecera recibiría inglés en un servidor inglés. Sin
   cabecera o sin idioma que el servidor hable, español. Nada se guarda ni se pone en
   *cookie*: la SPA envía la cabecera con el idioma elegido en el pie (`languageInterceptor`,
   solo a URLs relativas) y el navegador manda la suya por defecto.
4. **Los textos que Spring produce por su cuenta** entran por el mismo embudo: los de
   enlace («Falta el parámetro obligatorio '{0}'.») son plantillas en el manejador; los de
   validación se traducen uno a uno (`messages.translate(error.getDefaultMessage())`) —los
   `message = "…"` propios por el diccionario, los de Hibernate Validator por su propio
   `LocaleContextMessageInterpolator`—; los de `BadCredentialsException` y
   `ResponseStatusException` (`PublicRef`) se buscan tal cual (clave sin entrada → español).
5. **Puerta: `tools/i18n-map server-check`** lee las fuentes Java sin ejecutarlas: quita
   comentarios, localiza las llamadas que emiten texto (`new XException(`,
   `NotFoundException.of(`, `build(HttpStatus.X, …)`, `super(HttpStatus.X, …)`,
   `MessageKey.of(`, `messages.translate(`, `PublicRef.idOf(…, "…")`, `rejections.reject(…,
   "…")`, `message = "…"` de anotaciones), pliega constantes `static final` como el
   compilador (también entre ficheros) y las ramas de un condicional, y cruza las claves con
   `src/main/resources/i18n/*.json`. Fallan: clave sin entrada, entrada huérfana o vacía,
   marcadores `{n}` que no coinciden y **un literal concatenado con una variable** (la
   regresión que esta ronda corrige). Una variable sin literal (`throw new
   BadRequestException(reason)`) es un paso de mano que la herramienta lista en
   `server-report` para revisión humana, no un fallo; para que no haya ninguno opaco,
   `PasswordPolicy.require(...)` lanza sus textos donde los declara y
   `EditHistoryService` pasa `MessageKey` en vez de `String`. `make i18n-check` ejecuta las
   dos mitades (SPA y servidor).

## Consecuencias

- **Un cliente inglés recibe inglés en toda la cadena**: dominio, enlace, validación,
  seguridad y modo privado; 300 claves en el diccionario del servidor. El contrato HTTP no
  cambia (mismo documento, mismo `status`); solo el idioma del `detail` y de `errors[]`.
  Las 499 pruebas previas siguen afirmando sobre el español sin tocar una: sin cabecera la
  API responde como siempre.
- **Lo que queda en español a propósito**: los **correos** (confirmación y resumen
  semanal), las **notificaciones** guardadas («{usuario} respondió en «…»»), los
  **registros de moderación** y los *feeds* RSS/ICS. Son contenido que se escribe una vez
  para un destinatario concreto, no una respuesta a una petición con cabecera: necesitan
  `lang` en `UserSettings` (siguiente paso de B-43, con su migración) y una plantilla por
  idioma. La herramienta los deja fuera adrede (`String message = …` no es una anotación).
- **Riesgo asumido, igual que en el SPA**: cambiar un texto fuente rompe su traducción; la
  puerta lo señala en el mismo commit. Y un texto nuevo que llegue por variable no se ve:
  el informe lo lista, y la convención es declararlo donde se lanza.
- Coste: ~25 kB de JSON en el *jar*, una búsqueda en `HashMap` por respuesta de error y
  una cabecera `Accept-Language` (que CORS ya considera segura, sin *preflight* extra).
