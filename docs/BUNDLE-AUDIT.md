# Auditoría de bundle — frontend Angular

> Última revisión: **v2.4.6** (build de producción `ng build`, Angular CLI 19,
> esbuild). Los números pueden variar ligeramente entre compilaciones por el
> hash de contenido, pero el orden de magnitud se mantiene.

## Resumen

| Métrica | Valor |
|---|---|
| **Initial total** (lo que carga la portada) | **447 kB crudos ≈ 121 kB transferidos** |
| Total JS del build (51 ficheros) | ~960 kB crudos ≈ 255 kB gzip real |
| CSS total | 16 kB (1 hoja `styles-*.css`) |
| Rutas perezosas | todas; el `main` bootstrap pesa solo ~70 kB |
| Dependencias de terceros en runtime | **0 fuera del stack Angular** |

La aplicación carga de inicio menos de 125 kB comprimidos: framework,
polyfills, estilos globales y el shell. Cada página (perfil, hilo,
moderación, admin, ajustes…) viaja en su propio chunk que se descarga solo
al navegar.

## Desglose de chunks perezosos principales

| Chunk | Ruta | Crudo | Transferido |
|---|---|---|---|
| `profile-component` | `/miembros/…` | 74,6 kB | 16,0 kB |
| `thread-component` | `/t/…` | 70,8 kB | 15,9 kB |
| `moderation-component` | `/moderacion` | 50,3 kB | 10,8 kB |
| `admin-component` | `/admin` | 43,7 kB | 9,4 kB |
| `home-component` | `/` (árbol de foros) | 25,2 kB | 5,9 kB |
| `settings-component` | `/ajustes` | 24,7 kB | 6,7 kB |
| resto (30+ chunks) | login, registro, búsqueda, trofeos… | < 12 kB cada uno | — |

El chunk mayor (`profile-component`, 74,6 kB) es la página más completa del
foro: portada, pestañas de actividad, firma, estadísticas y hover card.
Ningún chunk de ruta supera 75 kB crudos.

## Dependencias

`package.json` declara **exclusivamente** el stack Angular
(`@angular/*` 19.2), `rxjs`, `tslib` y `zone.js`. No hay librerías de UI,
markdown, gráficos ni utilidades de terceros:

- El renderizado de markdown de mensajes y firmas es **in-house**
  (`shared/rich-text.ts`), decisión alineada con el criterio de seguridad de
  minimizar dependencias (R27): sin `marked`, sin DOMPurify, sin surface de
  supply-chain adicional.
- Los iconos son un componente SVG propio (`app-icon`), no una fuente de
  iconos.
- Las cifras en el HTML compilado confirman que no hay strings de
  librerías externas en los chunks.

## Presupuestos de Angular (angular.json)

| Presupuesto | Límite aviso | Límite error | Estado |
|---|---|---|---|
| `initial` | 600 kB | 1 MB | 447 kB — holgado |
| `anyComponentStyle` | 20 kB | 40 kB | perfil ~16 kB, el mayor |

El build de producción termina **sin ningún warning**.

## Observaciones y decisiones

1. **No hay acciones pendientes**: initial por debajo de la mitad del
   presupuesto y ninguna ruta con chunk desproporcionado.
2. El polyfill de zona (`zone.js`, 36 kB crudos) es el candidato natural a
   desaparecer si el proyecto migrara a `provideZonelessChangeDetection`
   (estable desde Angular 20.2 y modo por defecto de las apps nuevas en 21; aquí `app.config.ts` mantiene la zona a propósito, ADR 0017); no se planifica a corto
   plazo para no arriesgar estabilidad.
3. El CSS único de 16 kB es posible porque los estilos por componente se
   empaquetan dentro de cada chunk JS y se aplican al montar.
4. Cómo reproducir: `cd frontend && npx ng build` y leer la tabla
   «Initial total» del resumen, o `npm run build -- --verbose` para el
   listado completo de ficheros.
