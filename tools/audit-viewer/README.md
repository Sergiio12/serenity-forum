# `serenity-audit-viewer` — consola de auditoría del foro

El foro registra cada acción sensible en `audit_log` (altas, accesos fallidos,
invitaciones creadas o usadas, cambios de configuración, activación del segundo
factor). Esta herramienta lee ese registro —**de la API en vivo o de un volcado
exportado**— y permite filtrarlo, resumirlo, verlo en una ventana de escritorio
y exportarlo **redactado**, sin datos personales, para compartirlo en un informe
o en una incidencia.

Es Python de biblioteca estándar. La ventana usa Tkinter, que viene con Python
en Windows y macOS; en Linux puede requerir `python3-tk`. Todo lo demás
(`stats`, `export`, `pii`) funciona sin pantalla, que es como se usa en la CI.

## Uso

```bash
# Resumen de un volcado exportado por la API
PYTHONPATH=tools/audit-viewer/src python3 -m serenity_audit_viewer stats \
    --source auditoria.ndjson

# Contra la API en vivo (requiere ser administradora)
python3 -m serenity_audit_viewer stats \
    --source http://localhost:8080 --token "$SERENITY_TOKEN" \
    --filter 'severity>=warning'

# Ventana de escritorio (tema oscuro, filtros y exportación desde la interfaz)
python3 -m serenity_audit_viewer gui --source auditoria.ndjson

# Exportar redactado para adjuntar a una incidencia
python3 -m serenity_audit_viewer export --source auditoria.ndjson \
    --redact --format md --out informe.md

# Comprobar que la redacción no deja escapar nada
python3 -m serenity_audit_viewer pii --source auditoria.ndjson

# Datos de ejemplo, para probar sin tocar el foro
python3 -m serenity_audit_viewer demo --out ejemplo.ndjson
```

### Órdenes

| Orden | Qué hace |
| ----- | -------- |
| `gui` | Abre la ventana: tabla de eventos, filtros, detalle y exportación. |
| `stats` | Resumen por texto: totales, ventana temporal, acciones y actores más frecuentes, horas de más actividad. |
| `export` | Escribe lo seleccionado en `csv`, `ndjson`, `json` o `md` (`--out`, `--redact`). |
| `pii` | Informe de datos personales que quedan en la selección (correo, IP, token, código de invitación, cifras largas). |
| `demo` | Genera un volcado de ejemplo (`--count`, `--out`): la herramienta se puede probar sin el foro. |
| `selftest` | Comprobación rápida del entorno (Tkinter, redacción, lectura de volcados). |

Opciones comunes: `--source` (fichero o URL de la API), `--token`,
`--filter`, `--limit`, `--redact`, `--format`, `--light`, `--title`.

### Origen de los datos

- **Fichero**: `.ndjson`, `.json` o `.csv`, tal cual sale de
  `GET /api/admin/audit/export`.
- **API**: `--source http://host:puerto --token <token de administración>` pide
  el mismo export con `Authorization: Bearer` y avisa si la respuesta no es la
  esperada.

## Filtros

Se escriben como `campo:valor`, separados por espacios, y se pueden combinar:

| Filtro | Ejemplo | Efecto |
| ------ | ------- | ------ |
| `actor:`, `action:`, palabra suelta | `actor:ana login_failed` | Subcadena, sin distinguir mayúsculas. Repetibles (se acumulan con **y**). |
| `category:` | `category:auth` | Área funcional: `auth`, `access`, `moderation`, `admin`, `content`, `otras`. |
| `severity>=` | `severity>=warning` | Umbral de gravedad: `info`, `notice`, `warning`, `critical` (también `>`, `:`, `=`). |
| `since:`, `until:` | `since:2026-09-01 until:2026-09-12` | Ventana temporal; `until` incluye el día completo. |
| `id:` | `id:4412` | Evento concreto. |

Los filtros se validan antes de leer nada: una expresión mal escrita sale con
código 2 y un mensaje que dice qué se esperaba, en lugar de devolver una tabla
vacía que parece «no hay nada».

## Redacción de datos personales

`--redact` sustituye por etiquetas: correo, token (JWT o `Bearer`), IP (IPv4 e
IPv6), código de invitación (`XXXX-XXXX-XXXX`) y cifras de 9 dígitos o más
(teléfonos, documentos). Cada regla lleva escrito **por qué** existe, en
`src/serenity_audit_viewer/redact.py`.

La orden `pii` enseña lo que **no** se ha redactado y dónde, para no compartir un
informe creyendo que está limpio: es la diferencia entre «confío en la
herramienta» y «lo he comprobado».

## Verificación

```bash
python3 -m unittest discover -s tools/audit-viewer -t tools/audit-viewer   # 74 pruebas
```

Las pruebas cubren el modelo de eventos, la lectura de los tres formatos, los
filtros, la redacción, los resúmenes, los cuatro formatos de exportación y la
línea de órdenes de punta a punta. La ventana no se prueba automáticamente
(necesita pantalla); su lógica —filtros, ordenación y redacción— sí, porque vive
fuera del código de la interfaz.

## Estructura

```
src/serenity_audit_viewer/model.py    evento de auditoría y sus campos derivados
src/serenity_audit_viewer/sources.py  lectura de NDJSON, JSON, CSV y de la API
src/serenity_audit_viewer/filters.py  lenguaje de filtros y su validación
src/serenity_audit_viewer/redact.py   reglas de anonimización, con su motivo
src/serenity_audit_viewer/stats.py    resúmenes y «lo más frecuente»
src/serenity_audit_viewer/report.py   exportación (csv, ndjson, json, md)
src/serenity_audit_viewer/demo.py     generador de volcados de ejemplo
src/serenity_audit_viewer/ui/         ventana Tkinter (tema y aplicación)
```
