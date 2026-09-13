# `serenity-version` — versionado del proyecto

La versión del foro vive en **cinco sitios** y todos tienen que decir lo mismo:

| Sitio | Qué se lee |
| ----- | ---------- |
| `apps/api-java/pom.xml` | `<version>` del proyecto Maven |
| `apps/web-angular/package.json` | `version` del paquete npm |
| `apps/web-angular/package-lock.json` | `version` y la del paquete raíz |
| `CHANGELOG.md` | la última versión con entrada |
| `README.md` | la insignia de versión |

Mantenerlos a mano funciona hasta el primer despiste, y un despiste aquí es un
despliegue que se cree 2.13.1 cuando el código ya es 2.13.2. Esta herramienta
los lee, los compara y **los escribe de una vez**, con SemVer y el formato
[Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/).

Es Python de biblioteca estándar: ni dependencias, ni entorno virtual, ni
`pip install` para usarla.

## Uso

```bash
cd <raíz del repositorio>

PYTHONPATH=tools/versioning/src python3 -m serenity_version show
```

O como comando instalado, si se prefiere:

```bash
pip install -e tools/versioning
serenity-version show
```

### Órdenes

| Orden | Qué hace |
| ----- | -------- |
| `show` | Versión actual y el valor de cada uno de los cinco sitios, con ✔ o ✖. |
| `check` | Sale con error si algún sitio discrepa. `--tag` compara además con la última etiqueta `vX.Y.Z` de Git: si la versión va por detrás, es un error; si va por delante, un aviso de «aún sin publicar». |
| `next major\|minor\|patch` | Calcula la versión siguiente sin tocar nada. |
| `bump major\|minor\|patch` | Escribe la versión siguiente en los cinco sitios y **añade la entrada del CHANGELOG** (`--date`, `--summary`, `--dry-run`, `--tag`). |
| `notes [versión]` | Notas de release de una versión (la última por defecto), en texto o a fichero (`--out`). |
| `tag` | Crea la etiqueta anotada de la versión actual sin cambiarla. |

Opciones comunes: `--root DIR` (por defecto, el directorio actual) y
`--format text|json|github`, donde `github` emite `::error::` y `::warning::`
con `file=` y `line=`, de forma que la CI anota la línea exacta que falla.

Códigos de salida: `0` correcto, `1` hay desajustes, `2` uso incorrecto.

## Flujo de una versión

```bash
python3 -m serenity_version check                      # 1. ¿está todo coherente?
python3 -m serenity_version bump minor \
    --summary "Mensajería privada con adjuntos"        # 2. escribe los cinco sitios
$EDITOR CHANGELOG.md                                   # 3. se completa la entrada
git commit -am "v2.14.0 — mensajería privada con adjuntos"
python3 -m serenity_version tag                        # 4. etiqueta anotada
python3 -m serenity_version notes --out release.md     # 5. notas para publicar
```

`bump --dry-run` enseña exactamente lo que se escribiría, sin escribir nada: es
la forma de comprobar la decisión antes de tocar cinco ficheros.

## Reglas que aplica

- **SemVer de verdad**: `pre-release` y `build` (`2.14.0-rc.1+sha.abc123`) se
  parsean y se ordenan según la especificación, no por comparación de cadenas
  (`2.9.0` es anterior a `2.10.0`).
- **La versión nunca retrocede**: `check --tag` avisa si el proyecto va por
  detrás de la última etiqueta publicada.
- **El CHANGELOG no se inventa**: `bump` inserta el encabezado con el formato
  del proyecto y respeta lo que ya haya escrito; si la entrada ya existe, no
  la duplica.
- **Todo o nada**: si un fichero no se puede escribir, la orden falla y no deja
  el repositorio a medias sin decirlo.

## Verificación

```bash
python3 -m unittest discover -s tools/versioning -t tools/versioning   # 60 pruebas
```

Las pruebas trabajan sobre `tests/fixtures/mini-repo`, un repositorio en
miniatura con los cinco sitios: comprueban el cálculo de versiones, el orden de
pre-releases, la escritura de cada fichero, la inserción en el CHANGELOG y los
códigos de salida de la línea de órdenes.

## Estructura

```
src/serenity_version/semver.py     parseo, comparación y cálculo de versiones
src/serenity_version/changelog.py  lectura e inserción de entradas
src/serenity_version/project.py    los cinco sitios: leer, comparar, escribir
src/serenity_version/gitops.py     etiquetas y estado del repositorio (sin libgit2)
src/serenity_version/cli.py        línea de órdenes y formatos de salida
tests/fixtures/mini-repo/          repositorio de prueba
```
