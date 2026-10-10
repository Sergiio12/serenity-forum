# `serenity-doctor` — diagnóstico integral del entorno

El proyecto promete «construirse y ejecutarse sin sorpresas durante años»;
esta herramienta es la muletilla para cuando algo anda mal o para medir una
máquina nueva antes de insuflarle vida. Recorre en un segundo todo lo que
suele parar un arranque y devuelve un informe **con la vía de reparación
junto a cada hallazgo** —siempre apuntando a los scripts y a las versiones
que el propio repositorio fija.

Es Python de biblioteca estándar, sin instalación: el doctor tiene que
funcionar precisamente cuando nada más funciona.

## Uso

```bash
# Revisión pasiva (no toca nada fuera del repositorio)
PYTHONPATH=tools/doctor/src python3 -m serenity_doctor

# Desde otra ruta; informe legible por máquinas
PYTHONPATH=tools/doctor/src python3 -m serenity_doctor --repo /opt/serenity-forum --format json

# Los frentes activos son optativos
PYTHONPATH=tools/doctor/src python3 -m serenity_doctor --ports
PYTHONPATH=tools/doctor/src python3 -m serenity_doctor --live http://localhost:8080
```

### Frentes que revisa

| Frente | Qué mide | Pasa si… |
| ------ | -------- | -------- |
| Entorno | `java`, `node`, `npm`, `python3` existen y superan el suelo del repo (JDK 21, Node 22, npm 10, Python 3.10) | versión legible y suficiente |
| Migraciones Flyway | la carpeta `db/migration` existe, los nombres siguen `V{n}__nombre.sql`, no hay números duplicados ni huecos de V1 a Vn, y `db/migration-postgres` (la que corre en producción) tiene exactamente los mismos ficheros | secuencia cerrada y reflejada |
| Configuración de la API | `application.yml` lleva las claves vigentes (sesión, anti-sondeo, techos anti-flood…) y `jwt.secret` no es un literal débil ni de demostración | claves explícitas y secreto firmado |
| Artefactos construidos | `node_modules`, `dist/web`, el JAR y la base H2 | todo lo informativo marca vías, nunca rompe |
| Paquete offline | si existe `~/.m2/serenity/libs` (o `SERENITY_LIBS`), cada dependencia directa del `pom.xml` tiene su JAR; sin paquete solo informa | ningún artefacto del pom sin JAR (un paquete anterior al pom compila igual y revienta al arrancar) |
| Puertos (`--ports`) | 8080 y 4200 libres | libre o aviso con remedio |
| Foro en vivo (`--live URL`) | `/api/health` y `/api/site` responden | API funcionando |

### Severidades y códigos de salida

`✔ ok` · `ℹ info` (contexto) · `▲ warn` (arrancaría, con matices) ·
`✘ fail` (a arreglar). Salida `0` sin fallos; `1` con al menos un fallo;
`2` uso incorrecto — encadenable en scripts y CI.

## Desarrollo

```bash
# Pruebas (unittest, biblioteca estándar, sin red salvo puertos efímeros)
cd tools/doctor && python3 -m unittest discover -s tests -t .
```

Árbol: `model.py` (hallazgos, severidades y render texto/json), `checks.py`
(un frente por función) y `cli.py` (la única orden). El diseño deliberado:
los frentes **pasivos** no tocan nada fuera del repo, y los **activos**
(puertos y llamadas) solo corren si se piden expresamente.
