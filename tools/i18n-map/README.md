# serenity-i18n-map

Mapa de la internacionalización del SPA (ADR 0026). El texto fuente de la
interfaz está en español y hace de clave: una plantilla escribe
`{{ 'Iniciar sesión' | t }}` (o un componente `this.i18n.t('…')` / `tk('…')`)
y el diccionario de cada idioma —`apps/web-angular/src/assets/i18n/<idioma>.json`—
da la traducción. Esta herramienta mantiene las dos mitades sincronizadas sin
levantar el frontend. Solo librería estándar de Python (≥ 3.10).

```bash
make i18n-check                                   # puerta: dentro de `make check` y de la CI
make i18n-report                                  # cobertura por plantilla
PYTHONPATH=tools/i18n-map/src python3 -m serenity_i18n_map keys --lang en   # claves que faltan, como JSON
PYTHONPATH=tools/i18n-map/src python3 -m serenity_i18n_map wrap apps/web-angular/src/app/features/x/x.component.html --write
```

## Órdenes

| Orden | Qué hace | Código |
| ----- | -------- | ------ |
| `check` | Cada clave usada existe en cada diccionario; cada entrada del diccionario se usa; los `{marcadores}` de clave y traducción coinciden; una plantilla que ya usa `t` no deja texto sin pasar por el pipe («pantalla a medias»). | `0` en orden, `1` hallazgos |
| `report` | Tabla por plantilla (aparte o en línea): claves, textos pendientes y estado `completa` / `a medias` / `pendiente` / `sin texto` (sin prosa: un avatar, un icono; no cuenta en el total). | `0` |
| `keys --lang XX` | Las claves sin entrada en `XX.json`, como objeto JSON clave → clave, para rellenar. | `0` |
| `wrap FICHERO [--write]` | Envuelve los nodos de texto y los atributos legibles (`aria-label`, `placeholder`, `title`, `alt`) de una plantilla `.html` o de un componente `.ts` con plantilla en línea: `>Texto<` → `>{{ 'Texto' | t }}<`, `placeholder="…"` → `[attr.placeholder]="'…' | t"`; en un componente propio (`<app-…>`) el atributo es un *input* y queda `[placeholder]="'…' | t"`. Un `>` dentro de un atributo no cierra la etiqueta; `@let x = …;` y las entidades (`&ngsp;`) no son texto. | `0` |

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
