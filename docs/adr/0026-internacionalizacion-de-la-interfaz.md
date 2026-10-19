# ADR 0026 — Internacionalización de la interfaz: texto español como clave, diccionarios en tiempo de ejecución

**Estado:** aceptada · **Fecha:** 2026-10-11 · **Versión:** 2.110.0

## Contexto

Serenity nació en español y lo seguirá siendo por defecto: su comunidad, sus líneas de ayuda
y sus normas son hispanohablantes. La hoja de ruta tenía desde el principio una fila
«Internacionalización (español primero, inglés después) 💡» y el usuario la fijó como cuarto
y último paso de la ronda acordada (JaCoCo → resumen por correo → índice de búsqueda →
i18n). El SPA tenía **cero** infraestructura de idioma: ni `$localize`, ni `LOCALE_ID`,
ni catálogo; 46 plantillas (~6900 líneas) y una buena cantidad de texto en TypeScript
(toasts, etiquetas de navegación, opciones de ajustes, el catálogo de países con sus
líneas de crisis).

Las restricciones: sin dependencias nuevas (R27), sin romper las 698 pruebas del SPA ni
las 46 plantillas en un *big bang*, un **un solo despliegue** (nada de un `dist/` por
idioma), que lo no traducido degrade a español legible y nunca a una clave técnica, y que
una pantalla a medio traducir no pueda colarse sin que una puerta lo diga.

Se consideraron tres caminos:

1. **`@angular/localize` (i18n nativa, compilación por idioma).** Es la vía oficial, pero
   produce un *bundle* por idioma (dos despliegues o una redirección por ruta), exige
   marcar `i18n` en cada nodo y extraer XLIFF, no permite cambiar de idioma sin recargar,
   y su soporte en pruebas Jest obliga a cargar `$localize` en cada spec. Demasiado
   coste de arranque para dos idiomas y una traducción que avanza por pantallas.
2. **Una librería de i18n en tiempo de ejecución (ngx-translate o similar).** Resuelve lo
   anterior, pero es una dependencia nueva (R27) para algo que son 60 líneas de servicio,
   y trae claves técnicas (`auth.login.title`) que convierten cada plantilla en un mapa
   ilegible y obligan a inventar nombres para 500 textos.
3. **Servicio propio con el texto español como clave.** La plantilla sigue leyéndose en
   español —`{{ 'Iniciar sesión' | t }}`—, el diccionario inglés es un JSON plano
   `{"Iniciar sesión": "Sign in"}`, y lo que no tiene entrada se muestra tal cual.

## Decisión

Se adopta la tercera vía, como **fase 1 (solo frontend)**:

1. **`I18nService`** (`core/i18n/i18n.service.ts`): un `signal` `lang` (`'es' | 'en'`),
   `t(texto, params?)` que devuelve la entrada del diccionario o el texto fuente, con
   interpolación `{nombre}` (nulos → vacío), `locale()` para `Intl` (`es-ES` / `en-GB`),
   persistencia en `localStorage` (`serenity.lang`) y `<html lang>` actualizado por un
   `effect`. El diccionario inglés (`src/assets/i18n/en.json`) se **importa estáticamente**
   (`resolveJsonModule`): va dentro del *bundle*, no hay petición, no hay parpadeo de
   claves y las 106 suites existentes no necesitan `HttpClient` de más.
2. **El pipe `t`** (`core/i18n/t.pipe.ts`) es **impuro** a propósito: su resultado depende
   del idioma y no solo de la entrada; el coste es una búsqueda en un objeto por
   comprobación. `RelativeTimePipe` (`timeAgo`) pasa también a impuro y a traducir sus
   cadenas («hace 5 min» → «5 min ago»), con singular y plural como claves distintas.
3. **`tk(texto)`** es la identidad y sirve para marcar claves en tablas estáticas de
   TypeScript (etiquetas de navegación, opciones de ajustes, nombres y notas del catálogo
   de países) que la plantilla traduce después con `| t`. Los textos resueltos en el
   momento (toasts, diálogos de confirmación) llaman a `this.i18n.t(...)`.
4. **Español por defecto hasta completar la cobertura; después, el navegador decide.**
   Durante las fases 1 y 2 no se detectó el idioma del navegador: con la mitad de las
   pantallas traducidas, alguien con navegador en inglés habría visto una mezcla sin
   haberla pedido. Con las 62 plantillas completas (v2.113.0), sin elección guardada
   manda el primer idioma de `navigator.languages` que el foro hable (`en-US` → `en`) y
   el español es el repliegue. La elección explícita —desde el **pie de página** (visible
   sin sesión) y desde **Ajustes › Apariencia**— se recuerda en este navegador, no en la
   cuenta (igual que el modo calma o el país de las líneas de ayuda: un detalle de
   comodidad, no un dato personal).
4b. **Contexto en la clave cuando una palabra tiene dos traducciones.** `'Registro'` es a
   la vez el botón de crear cuenta («Sign up») y la pestaña del registro de moderación
   («Log»): la segunda se escribe `'Registro||bitácora'`. El diccionario indexa la clave
   completa y en español solo se muestra lo que precede a `||` (`sourceText`), así el
   texto fuente no cambia por culpa de la traducción.
5. **Convenciones legibles por una máquina.** Cada literal lleva su propio pipe
   (`cond ? ('A' | t) : ('B' | t)`), nunca `(cond ? 'A' : 'B') | t`, y los `t()` de
   TypeScript reciben un literal, no una concatenación. Así `tools/i18n-map` puede
   extraer las claves sin ejecutar nada.
6. **`tools/i18n-map`** (Python, librería estándar) es la puerta: `check` falla si una
   clave usada no tiene traducción, si una entrada del diccionario ya no se usa, si los
   `{marcadores}` de clave y traducción no coinciden o si una plantilla que ya usa `t`
   deja texto sin pasar por el pipe («pantalla a medias»: o se traduce entera o no se
   empieza). `report` mide la cobertura, `keys` lista lo que falta como JSON y `wrap`
   envuelve una plantilla nueva para que la traducción empiece desde un diff y no desde
   cero. Entra en `make check` (`i18n-check`), en la CI y en `tools-test`.

Fase 1 cubre el **cascarón** (cabecera, navegación, campana, menú de cuenta, aviso PWA,
pie), **entrada** (login, registro), **portada**, **búsqueda**, **ajustes** (incluidos
baja de cuenta y resumen por correo), **ayuda** (normas y catálogo de países), **404**,
la **línea de crisis**, la **paginación** y los **tiempos relativos**: 542 claves,
12 de 69 plantillas (aparte o en línea) completas.

## Consecuencias

- Los textos del servidor (`ProblemDetail`, correos, RSS/ICS) siguen en español: la API no
  lee `Accept-Language` todavía. Es el siguiente paso natural (B-43: `MessageSource` con
  los mismos textos como clave) y no bloquea la fase 1 porque la SPA antepone su propio
  texto a la mayoría de errores (`problemMessage(error, fallback)` traduce el *fallback*).
- Las 57 plantillas restantes se traducen pantalla a pantalla (B-44) con el mismo flujo:
  `wrap` → revisar el diff → `keys` → traducir → `check` en verde (hecho en v2.111.0,
  v2.112.0 y v2.113.0: 62/62). Queda añadir `lang` a `UserSettings` para que la elección
  viaje con la cuenta, y los textos del servidor (B-43).
- El inglés de los recursos de ayuda es una traducción de la ficha, no de los servicios:
  las líneas siguen atendiendo en el idioma del país (se dice en la propia ficha, p. ej.
  «press 2 for Spanish»). Los nombres propios de organizaciones no se traducen.
- Coste medido (fase 1): el diccionario añade ~22 kB sin comprimir al *bundle* inicial
  (~100 kB con las 1917 claves de v2.113.0: 686 kB iniciales, 182 kB transferidos; un
  tercer idioma se cargará bajo demanda en vez de viajar en el *bundle*); el pipe
  impuro no aparece en los presupuestos de `angular.json` ni en el tiempo de las 698
  pruebas.
  **Revisión 2026-10-19 (v2.128.0, B-58):** con 1 964 claves el diccionario pesaba
  138 kB crudos / 40 kB transferidos en el arranque de *todos* los visitantes; ahora es
  un chunk propio cargado con `import()` la primera vez que se pide inglés, y un
  `provideAppInitializer` espera a `I18nService.whenReady()` antes del primer pintado
  (sin parpadeo de claves). El visitante en español no lo descarga; el que arranca en
  inglés lo recibe en paralelo con la aplicación. `set(lang)` devuelve la promesa de
  los textos ya en pantalla; mientras llegan, `t` muestra el español, nunca una clave.
  Medido: arranque 700 → 526 kB crudos, 186 → 140 kB transferidos
  (`docs/BUNDLE-AUDIT.md`).
- Riesgo asumido: una cadena fuente que cambie en español rompe su traducción (la clave
  deja de existir y la entrada queda huérfana). Es deliberado —la puerta lo detecta en el
  mismo commit— y preferible a claves técnicas que se desincronizan en silencio.
