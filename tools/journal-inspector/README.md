# `serenity-journal-inspector` — inspector del diario unificado

Desde la 2.19.0, el foro escribe todo en una sola bitácora (`event_journal`):
auditores de seguridad, acciones del equipo, moderación y sistema, cada fila
con canal, nivel, actor, IP y **`correlation_id`**. El panel web la enseña
plana; esta herramienta es el segundo asiento de la administración: lee el
diario —**de la API en vivo o de un volcado NDJSON**—, lo filtra, lo resume,
lo exporta y, sobre todo, **reconstruye la cadena completa de un incidente**
cruzando canales mediante su marca de correlación.

Es Python de biblioteca estándar, sin instalación: un `python3` limpio basta.
Toda la entrada/salida es texto; igual vale en una sesión de recuperación que
en la CI.

## Uso

```bash
# Generar un volcado de ejemplo (puede probarse sin foro ni pantalla)
PYTHONPATH=tools/journal-inspector/src python3 -m serenity_journal_inspector \
    demo --out ejemplo.ndjson

# Cola del diario y resumen, volcado o en vivo
PYTHONPATH=tools/journal-inspector/src python3 -m serenity_journal_inspector \
    tail --source ejemplo.ndjson --level WARN
PYTHONPATH=tools/journal-inspector/src python3 -m serenity_journal_inspector \
    stats --source http://localhost:8080 --token "$SERENITY_TOKEN"

# La estrella: la cadena completa de una marca (u ordenada de pulsos)
PYTHONPATH=tools/journal-inspector/src python3 -m serenity_journal_inspector \
    correlate --source ejemplo.ndjson --correlation <marca>
PYTHONPATH=tools/journal-inspector/src python3 -m serenity_journal_inspector \
    correlate --source ejemplo.ndjson --pulses --minimum 3

# Exportar la selección tal cual la lee después el propio inspector
PYTHONPATH=tools/journal-inspector/src python3 -m serenity_journal_inspector \
    export --source ejemplo.ndjson --format csv --out informe.csv

# Incidencias del registro de sistema y su cierre (solo en vivo)
PYTHONPATH=tools/journal-inspector/src python3 -m serenity_journal_inspector \
    incidents --source http://localhost:8080 --token "$SERENITY_TOKEN" --open
PYTHONPATH=tools/journal-inspector/src python3 -m serenity_journal_inspector \
    resolve --source http://localhost:8080 --token "$SERENITY_TOKEN" --id 41 42
PYTHONPATH=tools/journal-inspector/src python3 -m serenity_journal_inspector \
    resolve --source http://localhost:8080 --token "$SERENITY_TOKEN" --all --yes

# Comprobación rápida del entorno y de la lógica
PYTHONPATH=tools/journal-inspector/src python3 -m serenity_journal_inspector selftest
```

### Órdenes

| Orden | Qué hace |
| ----- | -------- |
| `tail` | Cola del diario con filtros (canal, nivel/umbral, actor, IP, término, ventana), una línea por evento. |
| `stats` | Totales, ventana temporal, canales, niveles y los actores/acciones dominantes. |
| `correlate` | Reconstruye un `correlation_id` en orden temporal cruzando canales (`--correlation`) o lista los pulsos más largos (`--pulses`). |
| `export` | Escribe la selección en `ndjson` (reelible por el propio inspector), `csv` o `md`. |
| `incidents` | Incidencias del registro de sistema, con filtro por nivel, origen y solo abiertas. |
| `resolve` | Cierra incidencias por id o todas las abiertas (`--all --yes`), solo contra la API en vivo. |
| `demo` | Genera un volcado con un incidente correlacionado seis pasos y ruido realista; determinista por `--seed`. |
| `selftest` | Prueba interna: no toca red ni ficheros, verifica el comportamiento esperado en un minuto. |

### Fuentes y filtros, el mismo contrato en todas las órdenes

- **`--source archivo.ndjson`**: volcado local. Un evento por línea, nombres de
  la API; exactamente lo que escribe `export --format ndjson` y `demo`.
- **`--source http://localhost:8080 --token TOKEN`**: el foro en vivo. El
  diario es de administración (ADR 0007), así que el token debe ser de una
  cuenta **ADMIN**; `403` o `401` devuelven la explicación amistosa.
- Los filtros (`--channel --level --exact-level --actor --ip --term --since
  --until`) se aplican del lado del cliente y funcionan exactamente igual
  contra un volcado y contra la API: en vivo además se adelantan al servidor
  para no traer de más.
- **`--limit`** acota lo leído (por defecto 500), y la paginación de la API se
  recorre sola a pasos de 100 —que es, además, el techo duro del servidor.

### Códigos de salida

`0` todo bien · `1` nada que mostrar con ese criterio (cadena inexistente,
filtro vacío) · `2` uso incorrecto o fuente ilegible (volcado roto informa la
línea exacta, la API explica cada 401/403/timeout).

### Qué ve cada canal

| Canal | Ejemplos de `action` |
| ----- | -------------------- |
| `audit` | Peticiones autenticadas y anónimas relevantes, entradas de panel |
| `security` | Login, 2FA, sesiones revocadas, banderas de IP |
| `moderation` | Reportes, sanciones, renombres de etiquetas, cuentas relacionadas |
| `system` | Lotes del nucleo, límites agotados, recibos del barrido de retención (`observability_purged`) |

## Desarrollo

```bash
# Pruebas (unittest, biblioteca estándar, sin red)
cd tools/journal-inspector && python3 -m unittest discover -s tests -t .
```

Árbol: `model.py` (contrato de la API, tolerante), `sources.py` (volcado +
cliente urllib con errores de dominio), `filters.py` (el criterio único),
`stats.py`, `correlate.py` (las cadenas), `report.py` (exportadores), `demo.py`
(los datos ficticios) y `cli.py` (las órdenes). Política de la casa de
`tools/`: sin dependencias, pruebas propias, salidas encadenables.
