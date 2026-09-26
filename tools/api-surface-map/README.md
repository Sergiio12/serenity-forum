# api-surface-map

Cruce estático de la superficie API del foro: **cada llamada HTTP directa del
frontend Angular** (`this.http.*('/api/...')`) se compara con **cada ruta
`@*Mapping` del backend Spring**. Nació para verificar, sin CI, los endpoints
escritos «a ciegas» (p. ej. el «marcar todo leído» y la búsqueda por autor).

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
  `/api/notifications/stream` por SSE/`EventSource` —el mapa solo lee
  `this.http.*`—) y otras son candidatas a retirada o a futura UI.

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
