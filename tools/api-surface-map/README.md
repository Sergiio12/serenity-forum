# api-surface-map

Cruce estático de la superficie API del foro: **cada llamada HTTP directa del
frontend Angular** (`this.http.*('/api/...')`) se compara con **cada ruta
`@*Mapping` del backend Spring**, y ambas con **el manual `docs/API.md`**.
Nació para verificar, sin CI, los endpoints escritos «a ciegas» (p. ej. el
«marcar todo leído» y la búsqueda por autor); después aprendió a leer el
manual para que no prometa rutas que nadie sirve ni calle las que existen.

Solo librería estándar; se ejecuta tal cual está en el repositorio:

```bash
make api-surface                                   # texto, exit 1 si hay rotas
PYTHONPATH=tools/api-surface-map/src python3 -m serenity_api_surface_map --json
```

## Qué detecta

- **ROTA** — el frontend llama y nadie sirve:
  - `path`: no existe ninguna ruta con ese camino (404 en producción).
  - `method`: la ruta existe pero con otro verbo (405).
  Las rotas hacen fallar el check (exit 1) y se corrigen en el momento: no hay
  política de excepciones.
- **sin uso** — rutas del backend sin consumidor en el frontend. Informativo,
  nunca falla: algunas son deliberadas (`/api/health` para la CI,
  `/api/notifications/stream` por SSE/`EventSource`, `/api/feed/rss.xml` para
  lectores de RSS —el mapa solo lee `this.http.*`—) y otras son candidatas a
  retirada o a futura UI.
- **SIN DOCUMENTAR** — una ruta del backend que `docs/API.md` no menciona.
  Falla: el manual es el contrato que leen quienes no abren el código.
- **FANTASMA** — una fila del manual cuya ruta (con alguno de sus verbos) no
  sirve nadie. Falla: así se encontraron `/leaderboard` y `/system/**`, que
  llevaban versiones retiradas.

## Cómo lee el manual

Solo las filas de tabla cuya primera celda es un verbo (`GET`, `GET/PUT`,
`POST/DELETE`…). De la segunda celda toma cada tramo en acento grave:

- `{ids, action}` es una pista del cuerpo, no una ruta; se ignora.
- `POST /moderation/bans/{id}/lift` trae su propio verbo y manda sobre el de la fila.
- Un tramo que no es ruta absoluta se lee **respecto al anterior de la misma
  fila**: `/move` tras `/threads/{id}/rename` es `/threads/{id}/move`;
  `…/unread-count` tras `/notifications` es `/notifications/unread-count`;
  `/poll/close` tras `/threads/{id}/poll/vote` sustituye tantos segmentos
  finales como trae. Se prueban las lecturas razonables y basta con que una
  exista.
- Las rutas van sin `/api`; `{u}`, `{id}`, `{key}` colapsan a `{}` y la
  *query string* se descarta, como en el resto del mapa.
- No se usa `|` dentro de una celda: rompe la tabla y la lectura. Dos rutas,
  dos filas.

`--docs ''` omite el manual; `--docs otro.md` comprueba otro fichero (y falla
si no existe). Por defecto se lee `docs/API.md` cuando está.

## Cómo normaliza

- `${id}` (template literals) y `{id}` (Spring) colapsan a `{}`.
- El *query string* no distingue rutas: `/api/x?p=1` ≡ `/api/x`.
- Anotaciones *fully-qualified* (`@org.springframework.web.bind.annotation.
  GetMapping("...")`) se reconocen igual que las cortas.
- Llamadas multilínea (`this.http\n  .post(...)`) y genéricos anidados
  (`get<Page<Item>>`) también cuentan.

## Limitaciones honestas

- Solo URLs completas en un literal o *template literal*. Un fragmento
  concatenado (`'/api/x/' + slug`) no es resoluble estáticamente y se ignora
  (el estilo del repo usa *template literals*, y el test lo fija).
- Los parámetros `@RequestParam`/cuerpos no se cruzan: el contrato verificado
  es VERBO + RUTA, que es lo que rompe con 404/405.
- El *scan* del frontend excluye `*.spec.ts` (las pruebas usan mocks).

## Pruebas

```bash
python3 -m unittest discover -s tools/api-surface-map -t tools/api-surface-map
```
