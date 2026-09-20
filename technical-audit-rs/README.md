# audit-rs — módulo externo de auditoría técnica

Servicio **independiente** que recoge, guarda y diagnostica las señales técnicas
del foro Serenity: respuestas 4xx/5xx, excepciones, incidentes abiertos,
correlaciones entre peticiones y su retención.

No forma parte de la aplicación. Es otro proceso, en otro puerto, con otra base
de datos y otra autenticación.

## Por qué existe aparte

La **administración funcional** (borrar mensajes, banear usuarios, resolver
denuncias, renombrar etiquetas) y la **administración técnica** (ver una traza,
inspeccionar una consulta, medir latencias, decidir la retención) son oficios
distintos con riesgos distintos. Si comparten panel y credenciales, un
administrador de la comunidad acaba pudiendo ver información interna del sistema
que no necesita para su trabajo — y un fallo técnico acaba siendo visible en la
interfaz que usa quien gestiona la comunidad.

De ahí las cuatro reglas que definen este módulo:

| # | Regla | Cómo se garantiza |
|---|-------|-------------------|
| 1 | La aplicación **no lee** esta base de datos | Proceso y fichero propios; la API usa H2 (`apps/api-java/data/serenity`), aquí SQLite |
| 2 | La aplicación **no ve** este código ni su estructura | Sin rutas de administración técnica en la SPA ni en la API; sin dependencias cruzadas |
| 3 | La aplicación solo **envía** señales | Ingesta por HTTP con un token propio, unidireccional y de solo escritura |
| 4 | Entrar aquí exige **credenciales técnicas** | Tabla de operadores propia, hashes propios, sesiones propias |

## Decisiones técnicas

**Rust, sin crates.** Solo la biblioteca estándar y `libsqlite3` del sistema por
FFI. Consecuencias: el build no descarga nada (funciona con la red cortada,
`CARGO_NET_OFFLINE=1`), la superficie de suministro es cero y el binario de
release pesa ~330 KB. El precio es escribir a mano lo que otros resuelven con
una dependencia (HTTP/1.1, JSON, hashing), que aquí se hace con pruebas sobre
vectores conocidos.

**`unsafe` confinado.** La crate lo prohíbe (`#![deny(unsafe_code)]`) y solo
`src/db` lo reactiva, porque ahí está el FFI. Si mañana alguien escribe `unsafe`
en otro módulo, no compila: la frontera la vigila el compilador, no una revisión.

**SQLite en modo serializado.** Las conexiones se abren con
`SQLITE_OPEN_FULLMUTEX`, que es lo que permite moverlas entre hilos. Las
distribuciones de Linux suelen compilar libsqlite3 en modo multi-hilo (no
serializado), así que la bandera no es decorativa: `src/db` tiene una prueba que
mueve una conexión a otro hilo y la usa allí.

**Lints como en el resto del proyecto.** Clippy con `pedantic` y `-D warnings`,
más `rustfmt --check`: el estilo no se discute en las revisiones.

## Puesta en marcha

```bash
scripts-agent-ai/bootstrap-rust.sh    # toolchain 1.88.0 fijado (si no tienes rustup)
make audit-rs-build          # compila
make audit-rs-test           # pruebas
make audit-rs-lint           # clippy -D warnings y rustfmt --check
```

Quien ya tenga `cargo` en el PATH no descarga nada: el bootstrap lo detecta y se
aparta. La versión queda fijada igualmente en `rust-toolchain.toml`.

## Configuración

Todo llega por entorno; nada sensible se escribe en el repositorio.

| Variable | Por defecto | Significado |
|----------|-------------|-------------|
| `SERENITY_AUDIT_DB` | `data/audit-rs.sqlite3` | Fichero de la base de datos del módulo |
| `AUDIT_RS_STRICT` | *(vacía)* | Si está definida, los `make audit-rs-*` fallan en vez de saltarse cuando no hay toolchain (la CI la usa) |

## Estado

| Pieza | Estado |
|-------|--------|
| Toolchain reproducible y verificado | hecho |
| Capa de datos (SQLite por FFI, transacciones, PRAGMAs) | hecho, 19 pruebas |
| Esquema y migraciones del almacén técnico | pendiente |
| Ingesta HTTP autenticada (la aplicación envía señales) | pendiente |
| Operadores, hashes y sesiones propias | pendiente |
| Consultas de diagnóstico, correlación y retención | pendiente |
| Retirada de la auditoría técnica de la API y de la SPA | pendiente |

Cada pieza entra con sus pruebas y su commit; esta tabla se actualiza con ellos.

## Estructura

```
technical-audit-rs/
├── Cargo.toml            # sin dependencias; lints fijados
├── rust-toolchain.toml   # Rust 1.88.0
├── build.rs              # resuelve y enlaza libsqlite3 en cada plataforma
└── src/
    ├── lib.rs            # raíz de la biblioteca: módulos y error de arranque
    ├── main.rs           # binario delgado
    ├── config.rs         # configuración por entorno, validada
    └── db/
        ├── mod.rs        # envoltura segura (lo único con `unsafe`)
        └── ffi.rs        # declaraciones de la C API de SQLite
```
