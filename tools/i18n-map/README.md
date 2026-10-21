# serenity-i18n-map

Mapa de la internacionalización del SPA (ADR 0026) y del servidor (ADR 0027).
El texto fuente está en español y hace de clave: una plantilla escribe
`{{ 'Iniciar sesión' | t }}` (o un componente `this.i18n.t('…')` / `tk('…')`),
la API lanza `new ConflictException("Ya sigues a {0}.", username)`, y el
diccionario de cada idioma —`apps/web-angular/src/assets/i18n/<idioma>.json` y
`apps/api-java/src/main/resources/i18n/<idioma>.json`— da la traducción. Esta
herramienta mantiene las mitades sincronizadas sin levantar nada. Solo librería
estándar de Python (≥ 3.10).

```bash
make i18n-check                                   # puerta: SPA + servidor, dentro de `make check` y de la CI
make i18n-report                                  # cobertura por plantilla y textos del servidor por fichero
PYTHONPATH=tools/i18n-map/src python3 -m serenity_i18n_map keys --lang en          # claves de la SPA que faltan, como JSON
PYTHONPATH=tools/i18n-map/src python3 -m serenity_i18n_map server-keys --lang en   # claves del servidor que faltan
PYTHONPATH=tools/i18n-map/src python3 -m serenity_i18n_map wrap apps/web-angular/src/app/features/x/x.component.html --write
```

## Órdenes

| Orden | Qué hace | Código |
| ----- | -------- | ------ |
| `check` | Cada clave usada existe en cada diccionario; cada entrada del diccionario se usa; los `{marcadores}` de clave y traducción coinciden; una plantilla que ya usa `t` no deja texto sin pasar por el pipe («pantalla a medias»). | `0` en orden, `1` hallazgos |
| `report` | Tabla por plantilla (aparte o en línea): claves, textos pendientes y estado `completa` / `a medias` / `pendiente` / `sin texto` (sin prosa: un avatar, un icono; no cuenta en el total). | `0` |
| `keys --lang XX` | Las claves sin entrada en `XX.json`, como objeto JSON clave → clave, para rellenar. | `0` |
| `wrap FICHERO [--write]` | Envuelve los nodos de texto y los atributos legibles (`aria-label`, `placeholder`, `title`, `alt`) de una plantilla `.html` o de un componente `.ts` con plantilla en línea: `>Texto<` → `>{{ 'Texto' | t }}<`, `placeholder="…"` → `[attr.placeholder]="'…' | t"`; en un componente propio (`<app-…>`) el atributo es un *input* y queda `[placeholder]="'…' | t"`. Un `>` dentro de un atributo no cierra la etiqueta; `@let x = …;` y las entidades (`&ngsp;`) no son texto. | `0` |
| `server-check` | Lee `apps/api-java/src/main/java` y cruza los textos que emite el servidor con `src/main/resources/i18n/*.json`: clave sin entrada, entrada huérfana o vacía, marcadores `{n}` que no coinciden y **un literal concatenado con una variable** (`"Ya sigues a " + nombre`: la clave cambiaría en cada petición; se escribe `"Ya sigues a {0}."`, nombre). | `0` en orden, `1` hallazgos |
| `server-report` | Textos por fichero Java y la lista de **pasos de variable** (`throw new BadRequestException(reason)`): el texto nace en otro sitio y la herramienta no lo ve; se revisan a mano y la convención es lanzar el literal donde se declara. | `0` |
| `server-keys --lang XX` | Las claves del servidor sin entrada en `XX.json`, como JSON para rellenar. | `0` |

## Convenciones que lee

- **Plantillas**: `'texto' | t` y `'texto' | t: { n: valor }`. Cada literal lleva su propio pipe —
  `cond ? ('A' | t) : ('B' | t)`, no `(cond ? 'A' : 'B') | t`— para que la clave sea
  extraíble sin ejecutar nada.
- **TypeScript**: `this.i18n.t('texto', params?)` para texto resuelto en el momento (toasts,
  diálogos) y `tk('texto')` para marcar una clave en una tabla estática que la plantilla
  traducirá después con `| t` (etiquetas de navegación, opciones, datos de países).
- **Contexto**: `'Registro||bitácora'` cuando una misma palabra española necesita dos
  traducciones. El diccionario indexa la clave entera (con `||`) y la SPA muestra en español
  solo lo que precede al separador; para la herramienta es una clave más.
- **Texto que no se traduce**: la marca, siglas y los nombres de los idiomas
  (`Serenity`, `RSS`, `Español`…). Un comentario `<!-- i18n-ignore -->` justo antes de un
  nodo lo excluye de la medida.
- **Java** (`server-*`): el argumento del mensaje de `new BadRequestException(` /
  `ConflictException` / `ForbiddenException` / `NotFoundException` / `RateLimitedException` /
  `BadCredentialsException` / `MailUnavailableException`, `NotFoundException.of(`,
  `MessageKey.of(`, `Notice.of(` (plantilla de notificación, ADR 0030), `messages.translate(`, `build(HttpStatus.X, …)`, `super(HttpStatus.X, …)`,
  `PublicRef.idOf(…, …, …, "…")`, `rejections.reject(…, …, …, "…")` y `message = "…"` dentro de
  una anotación. Se aceptan literales unidos con `+`, constantes `static final` de texto o
  número (se pliegan como hace el compilador, también entre ficheros: `AgePolicy.UNDERAGE_MESSAGE`
  incluye `MINIMUM_AGE`) y condicionales cuyas ramas son textos. Los comentarios y los bloques
  `"""` no cuentan; `String message = …` tampoco es una anotación.

## Lo que no hace

Es una heurística sobre el HTML crudo, no un analizador de plantillas Angular: mide
nodos de texto, atributos legibles y literales con pinta de prosa (acentos, varias
palabras con mayúscula inicial, puntos suspensivos). Un literal de una sola palabra
en minúscula (`'dark'`, `'page'`) no cuenta como texto, así que una etiqueta corta
escrita así se le escapa. Los literales de TypeScript se leen con sus escapes resueltos
(`'Hoy aprendí que…\n'` es la clave con el salto de línea real). No traduce: las
traducciones las escribe una persona.

Tras un `wrap --write`, revisa el *diff* a mano: el texto mezclado con interpolaciones
(`Editado ({{ n }})`), los ternarios en atributos y las cadenas de los `.ts` (toasts,
diálogos) se envuelven a mano con `| t: { n }`, `('A' | t) : ('B' | t)` y `this.i18n.t(...)`.

## Pruebas

```bash
python3 -m unittest discover -s tools/i18n-map -t tools/i18n-map
```
