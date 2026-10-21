# Auditoría de bundle — frontend Angular

> Última revisión: **v2.128.0** (2026-10-19; `ng build` de producción, Angular CLI 22,
> esbuild). Los números varían unos cientos de bytes entre compilaciones por el hash de
> contenido; el orden de magnitud se mantiene. La revisión anterior (v2.4.6: 447 kB
> iniciales) quedó muy atrás del producto: desde entonces la SPA sumó i18n, PWA,
> notificaciones push, moderación y administración completas.

## Resumen

| Métrica | v2.127.0 | **v2.128.0** |
|---|---|---|
| **Initial total** (lo que carga cualquier página) | 700,15 kB crudos ≈ 185,56 kB transferidos | **526,42 kB ≈ 139,67 kB** (−25 %) |
| `main` (cascarón de la aplicación) | 191,7 kB | **147,8 kB** |
| Chunk compartido del *framework* | 423,5 kB | **293,7 kB** |
| CSS global | 23 kB (1 hoja) | 23 kB |
| Total JS del build | 59 ficheros, ~1,6 MB crudos | 59 ficheros, ~1,6 MB |
| Rutas perezosas | todas | todas |
| Dependencias de terceros en tiempo de ejecución | 0 fuera del stack Angular | 0 |

## Qué cambió en v2.128.0 (B-58)

1. **El diccionario inglés dejó de viajar en el arranque.** `assets/i18n/en.json`
   (1 964 claves, 138 kB crudos / 40 kB transferidos) iba dentro del chunk compartido
   para todos los visitantes, también los que leen en español (la mayoría: el foro es en
   español). Ahora es un chunk propio (`en-json`) que `I18nService` carga con un
   `import()` dinámico la primera vez que se pide inglés. Un `provideAppInitializer`
   espera a `whenReady()` antes del primer pintado, así quien arranca en inglés no ve
   ninguna clave en español; quien arranca en español no descarga nada. Si el chunk no
   llega (sin red, *worker* viejo) la pantalla sigue en español y el siguiente cambio de
   idioma lo reintenta. ADR 0026 ya preveía esta carga bajo demanda «para un tercer
   idioma»; medido el coste, vale también para el segundo.
2. **`@angular/forms` salió del cascarón.** La puerta de sanción (`SanctionGateComponent`,
   que solo ve una cuenta sancionada) vive en `app.component` y era el único importador
   eager de `FormsModule`: 54 kB crudos de biblioteca por una caja de texto. La caja usa
   ahora `[value]`/`(input)` y el formulario `(submit)` nativo; el resto de formularios
   siguen con `FormsModule` dentro de sus rutas perezosas.

## Composición del arranque (v2.128.0)

| Pieza | Crudo | Contenido |
|---|---|---|
| Chunk compartido | 293,7 kB | `@angular/core` 176 kB, `@angular/router` 103 kB, `@angular/common` 39 kB, `rxjs` 24 kB, `platform-browser` 17 kB |
| `main` | 147,8 kB | `app.component` (cabecera, navegación, campana, menú, PWA) 63 kB; puerta de sanción 18 kB; *hover card* de miembro 11 kB; iconos 9,5 kB; avisos, confirmaciones, línea de crisis, servicios del núcleo |
| Pequeños | ~27 kB | polyfills (`zone.js`), `tslib`, arranque |
| `styles` | 23 kB | hoja global (el resto va en cada componente) |

## Chunks perezosos principales

| Chunk | Ruta | Crudo | Transferido |
|---|---|---|---|
| `admin-component` | `/admin` | 149,0 kB | 24,7 kB |
| `en-json` | diccionario inglés (solo si se pide) | 138,4 kB | 39,7 kB |
| `moderation-component` | `/moderacion` | 121,9 kB | 23,8 kB |
| `thread-component` | `/t/…` | 106,4 kB | 22,6 kB |
| `profile-component` | `/miembros/…` | 93,5 kB | 19,5 kB |
| `settings-component` | `/ajustes` | 55,9 kB | 13,5 kB |
| `home-component` | `/` | 38,7 kB | 9,0 kB |
| resto (40+ chunks) | eventos, búsqueda, recursos, clasificación, alta, notificaciones… | < 23 kB cada uno | — |

## Presupuestos (`angular.json`)

| Presupuesto | Aviso | Error | Estado |
|---|---|---|---|
| `initial` | 800 kB | 2 MB | 526 kB |
| `anyComponentStyle` | 20 kB | 40 kB | el mayor, el perfil, por debajo |

El build termina sin ningún aviso (`make web-build` falla si aparece uno).

## Candidatos siguientes (no planificados)

- `app.component` (63 kB) concentra cabecera, campana, menú de cuenta, aviso PWA y lector
  de secciones; separar la campana y el menú en `@defer` ahorraría ~20 kB al visitante
  anónimo, a cambio de un parpadeo al abrirlos. No compensa hoy.
- `zone.js` (~36 kB) desaparecería con `provideZonelessChangeDetection` (ADR 0017 lo
  aplaza a propósito).
- `@angular/router` 103 kB es el precio de las rutas perezosas con `withViewTransitions`;
  no hay alternativa sin dependencia nueva.

## Cómo reproducir

`make web-build` imprime la tabla «Initial total». Para el desglose por fichero:
`cd apps/web-angular && npx ng build --stats-json --output-path /tmp/webstats` y leer
`/tmp/webstats/browser-stats.json` (`outputs[chunk].inputs[fichero].bytesInOutput`).
