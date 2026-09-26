# `guard` — auditor estático del repositorio

Vigila en cada cambio lo que un revisor humano se salta por prisa: credenciales
que se cuelan en un commit, migraciones que borran datos, `console.log` de
depuración, pruebas desactivadas, deuda anotada y ficheros desmesurados.

Es un **binario único escrito en Zig**, sin dependencias ni tiempo de ejecución:
recorre el árbol, aplica patrones y termina en milisegundos, así que se puede
ejecutar en cada pull request y antes de cada commit. La política del
repositorio vive en [`.guard`](../../.guard), en la raíz, no escondida en el
código del auditor.

## Uso

```bash
# Una vez: prepara el compilador (rueda oficial de Zig en PyPI)
bash scripts-agent-ai/bootstrap-tools.sh

# Compilar y ejecutar contra el repositorio actual
cd tools/guard && zig build
tools/guard/zig-out/bin/guard --root .
```

Con `make`:

| Objetivo | Qué hace |
| -------- | -------- |
| `make audit` | Compila y audita el repositorio |
| `make guard-test` | Pruebas unitarias (`zig build test`) y de oro (`tests/golden.sh`) |
| `make guard-build` | Solo compila |

## Línea de órdenes

```
guard [RUTA] [opciones]

  --root DIR            raíz del árbol a auditar (por defecto, el directorio actual)
  --format text|json|github
                        salida legible, JSON o anotaciones de GitHub Actions
  --rule NOMBRE         audita solo esa regla (repetible)
  --strict              los avisos también hacen fallar (código 1)
  --quiet               solo el veredicto final
  --list-rules          catálogo de reglas con su gravedad
  --version             versión del auditor
```

Códigos de salida, pensados para encadenarse en la CI:

| Código | Significado |
| ------ | ----------- |
| `0` | Sin hallazgos (o solo avisos, si no se pasa `--strict`) |
| `1` | Hay hallazgos que incumplen la política |
| `2` | Uso incorrecto: ruta inexistente, regla desconocida, opción mal escrita |

## Reglas

| Regla | Gravedad | Qué señala |
| ----- | -------- | ---------- |
| `secrets` | error | Credenciales de verdad: `-----BEGIN * PRIVATE KEY-----`, `AKIA…` (AWS), `sk_live_…` (Stripe), `ghp_…` (GitHub), `xoxb-…` (Slack). Estar en el repositorio ya es un incidente. |
| `credentials-in-code` | aviso | Contraseñas y claves literales (`password = "…"`) en el código de la aplicación, con el valor a la vista. |
| `destructive-migration` | error | Migraciones Flyway con `DROP TABLE`, `TRUNCATE` o `DELETE FROM` sin `WHERE`: la historia no se reescribe, se compensa con una migración nueva. |
| `debug-output` | error | Restos de depuración en el código de la aplicación: `System.out`, `printStackTrace()`, `console.log`, `debugger`. |
| `focused-test` | error | Pruebas enfocadas o desactivadas (`.only`, `fit(`, `xit(`, `@Disabled`): la suite se pone en verde sin haber probado nada. |
| `todo-budget` | aviso | Marcas `TODO:`, `FIXME`, `XXX:` en el código por encima del presupuesto del `.guard`. Cuenta **palabra completa y en mayúsculas**: «todo el mundo» no es deuda. |
| `oversized-file` | aviso | Ficheros de código que pasan del techo de líneas: esconden responsabilidades mezcladas. |
| `large-file` | aviso | Ficheros versionados de más de 1 MiB: el repositorio no es un almacén de binarios. |

Las rutas de test y de documentación se excluyen solas donde la regla no tiene
sentido (una prueba *debe* llevar valores falsos de contraseña; un `.md` puede
ser largo). Esas listas están en `src/rules.zig`, con el motivo escrito al lado.

## La política: `.guard`

Fichero de `clave = valor` en la raíz del repositorio, comentado y revisable en
el diff:

```ini
ignore = vendor/**                      # no auditar esta ruta con ninguna regla
ignore.oversized-file = apps/**/*.scss  # solo esa regla, las demás siguen
rule.focused-test = warning             # subir o bajar la gravedad
budget.todo-budget = 0                  # umbral de la regla
max-file-lines = 1000                   # atajo de budget.oversized-file
max-file-bytes = 1048576                # atajo de budget.large-file
```

Los patrones son comodines tipo `.gitignore` (`*` no cruza barras, `**` sí, `?`
un carácter) y se comparan con la ruta relativa a la raíz auditada.

### Excepciones puntuales, con motivo

Cuando la excepción es de una línea concreta y no de todo un fichero, se marca
en el propio código, con el motivo a la vista del revisor:

```java
System.out.println("aviso de arranque"); // guard:allow debug-output — es la salida del programa
```

Y para un fichero entero: `guard:allow-file`. Ambos son visibles en el diff;
la política del `.guard`, en cambio, se discute una vez y queda estable.

## Verificación

```bash
zig build test                  # pruebas unitarias de glob, reglas, config e informe
bash tests/golden.sh            # prueba de oro: compara la salida con tests/expected/
```

`tests/golden.sh` ejecuta el auditor contra `fixtures/sample`, un repositorio de
juguete **con defectos a propósito** (secretos, migraciones destructivas,
pruebas enfocadas, deuda), y exige que la salida coincida exactamente con la
guardada. Si una regla deja de disparar o el informe cambia de forma, la prueba
lo dice con un `diff` en lugar de dejar que el fallo llegue a producción.

## Estructura

```
src/main.zig     recorrido del árbol, línea de órdenes, informe y códigos de salida
src/rules.zig    catálogo de reglas y patrones (el «qué»)
src/config.zig   lectura de .guard y validación de claves (el «cuánto»)
src/glob.zig     comodines de ruta
src/report.zig   formatos de salida (texto, JSON, GitHub)
fixtures/sample  repositorio de ejemplo con defectos deliberados
tests/expected   salida esperada de la prueba de oro
```

Un cambio de regla se acompaña de: la prueba unitaria que lo demuestra, la
actualización de `tests/expected/` si cambia el informe, y la línea de
`CHANGELOG.md`. El auditor vigila todo el repositorio, así que también se
vigila a sí mismo (su propio código respeta el presupuesto que impone).
