# audit-rs — módulo externo de auditoría técnica

Servicio **independiente** que recoge, guarda y diagnostica las señales técnicas
del foro Serenity: respuestas 4xx/5xx, excepciones, incidentes abiertos,
correlaciones entre peticiones y su retención. Trae su propia **consola web de
exploración** —al estilo de Kibana: barra de consulta, histograma, facetas,
detalle con correlación, vistas guardadas— servida por el mismo binario, y una
**aplicación gráfica de escritorio** (`desktop/`, Java 21 + Swing, sin
dependencias) que habla con las mismas rutas.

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
una dependencia (HTTP/1.1, JSON, hashing y ahora también el protocolo de MySQL),
que aquí se hace con pruebas sobre vectores conocidos. El binario de release
pesa 841 KB con la consola web embebida.

**La consola web va dentro del binario y sin build de front.** Un documento
HTML, una hoja de estilos y un fichero JavaScript en `src/console/`, embebidos
con `include_str!`. Nada de `node_modules`, empaquetadores ni CDN: la misma
regla de dependencias que el resto, aplicada al navegador. La página se sirve
con una `Content-Security-Policy` estricta (`default-src 'none'`, sin script en
línea) y no contiene datos: todo lo que pinta lo pide a `/api/*` con la sesión
de operador. El lenguaje de consulta se analiza **en el servidor** y es el
servidor quien devuelve las cláusulas interpretadas; así las píldoras de filtro
reflejan lo que de verdad se aplicó, y la misma sintaxis sirve desde `curl`.

**La aplicación de escritorio es Java del JDK y nada más.** `desktop/` es un
cliente HTTP del mismo servicio, con ventana nativa: Swing (`java.desktop`),
`java.net.http` y un JSON propio de 200 líneas. Java porque el equipo ya lo
tiene —la API es Spring Boot— y porque el JDK 21 trae el kit de ventanas, el
cliente HTTP y el pintado 2D sin descargar nada; el mismo principio de
dependencias que la crate, aplicado al escritorio. No es Rust porque un kit de
ventanas en Rust exige crates (y su árbol de transitivas), y este módulo no las
tiene. Comparte con la consola web el lenguaje de consulta, la codificación del
intervalo de las vistas guardadas y la paleta: una vista guardada desde el
navegador se abre igual desde la ventana. Y se prueba **sin pantalla**: Swing
pinta igual en `headless`, así que las pruebas y la CI dibujan la interfaz
sobre una imagen y dejan capturas PNG que se pueden mirar.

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

**MySQL es opcional y SQLite sigue siendo el predeterminado.** `src/mysql.rs`
implementa el protocolo de texto de MySQL sobre `std::net::TcpStream`, sin
crates, igual que el resto. La razón de que no sea el almacén por defecto es
justamente esa: SQLite llega como biblioteca del sistema probada por otros
durante veinte años, mientras que un cliente de protocolo escrito aquí lo
mantiene quien mantiene esto. Está verificado contra un servidor que habla el
protocolo de verdad —véase más abajo—, pero el almacén sigue sobre SQLite
mientras no se decida lo contrario.

## Puesta en marcha

### Compilar y verificar

```bash
scripts-agent-ai/bootstrap-rust.sh    # toolchain 1.88.0 fijado (si no tienes rustup)
make audit-rs-build                   # compila (AUDIT_RS_RELEASE=1 para release)
make audit-rs-test                    # pruebas
make audit-rs-lint                    # clippy -D warnings y rustfmt --check
```

Quien ya tenga `cargo` en el PATH no descarga nada: el bootstrap lo detecta y se
aparta. La versión queda fijada igualmente en `rust-toolchain.toml`.

### Arrancar el servicio

```bash
make audit-rs-serve TOKEN=$(openssl rand -hex 24)
```

El token es **obligatorio**: sin él el servicio no arranca, porque aceptaría
escrituras de cualquiera. También vale `SERENITY_AUDIT_INGEST_TOKEN` del entorno,
que es lo recomendable —un argumento queda en el historial del intérprete y en la
lista de procesos—. Opciones: `PORT=` (8790) y, en el guión, `--bind` y `--db`.

Esto es lo que imprime un primer arranque, ya con datos dentro:

```
audit-rs — módulo externo de auditoría técnica
  base de datos : data/audit-rs.sqlite3
  modo journal  : wal
  claves ajenas : 1
  sqlite3       : 3.40.1 (hilos: 1)
  escucha       : 127.0.0.1:8792
  retención     : 30 días
  credenciales  : data/audit-rs-credentials.txt
audit-rs: esquema migrado a la versión 1
audit-rs: esquema migrado a la versión 2
audit-rs: operador admin creado; credenciales en data/audit-rs-credentials.txt (cámbielas al entrar)
audit-rs: escuchando en 127.0.0.1:8792
```

El fichero de credenciales y la base viven en `technical-audit-rs/data/`, que
`.gitignore` excluye: no pueden entrar en el repositorio. Las credenciales se
generan una vez y se pueden cambiar al entrar.

### Abrir la consola web

Con el servicio en marcha, abre `http://127.0.0.1:8790/` en el navegador y entra
con las credenciales de `data/audit-rs-credentials.txt`. Lo que hay:

- **Barra de consulta** con un lenguaje propio, el mismo que acepta
  `GET /api/search?q=`. Los términos se combinan con AND:

  | Término | Qué filtra |
  |---------|-----------|
  | `level:ERROR,WARN` | nivel; la coma es «o» |
  | `source:api` · `host:api-2` · `actor:ana` · `method:POST` | igualdad por campo |
  | `path:/api/threads*` · `message:Fallo*` | comodín `*` en cualquier campo de texto |
  | `status:5xx` · `status:>=400` · `status:500..504` · `status:401,403` | estado HTTP |
  | `-source:security` · `-"tiempo agotado"` | negación; conserva las filas sin valor |
  | `is:open` · `is:resolved` · `id:42` · `corr:req-0047` | estado, identificador, correlación |
  | `"tiempo agotado"` | texto libre en mensaje, detalle, ruta y actor |

  Un término mal escrito no devuelve cero filas en silencio: devuelve `400` con
  la posición y los valores válidos, y la consola lo enseña.
- **Intervalo**: seis rápidos (15 min … 30 días) o absoluto; el histograma elige
  el ancho de barra solo (`bucket=auto`, unas 60 barras) y un clic en una barra
  hace zoom a ella.
- **Histograma** apilado por nivel, **facetas** (nivel, fuente, estado HTTP,
  host) con recuentos bajo el filtro actual —clic añade el término, Alt+clic lo
  niega— y **píldoras** por cada cláusula, que se quitan una a una.
- **Detalle** en panel lateral: campos con «+ filtrar», detalle completo, JSON,
  y la pestaña **Relacionados** con la misma petición (`correlation_id`) y la
  misma fuente a ±120 s. «Seguir la petición» abre la correlación entera.
- **Acciones**: resolver un incidente, **resolver lo filtrado**, exportar el
  filtro a **CSV** (fórmulas neutralizadas) y **vistas guardadas** compartidas
  entre operadores (tabla `saved_view`, migración 2).
- **Métricas**: una tarjeta por métrica con su último valor y la serie de la
  seleccionada en el intervalo.
- Estado en la URL (`#q=…&range=…&id=…`): recargar o compartir el enlace
  reproduce la vista. Refresco automático configurable; `/` enfoca la barra,
  `Esc` cierra, `j`/`k` recorren el detalle.

Las rutas nuevas que usa, todas con sesión de operador: `GET /api/whoami`,
`GET /api/search`, `GET /api/search/export`, `POST /api/search/resolve`,
`GET /api/incidents/{id}/related`, `GET|POST /api/views`,
`DELETE /api/views/{id}` y `GET /api/metrics/latest`. Los parámetros de
`/api/search`: `q`, `from`, `to` (segundos de época; última hora por defecto),
`bucket` (`auto` o segundos), `facets` (lista o vacío), `limit`, `offset`.

### Abrir la aplicación de escritorio

Con el servicio en marcha y un JDK 21 (el de `scripts-agent-ai/bootstrap-deps.sh`
vale; no hace falta Maven en Linux):

```bash
make audit-desktop-build                       # javac → desktop/target/classes
make audit-desktop-run URL=http://127.0.0.1:8790 OPERATOR=admin
```

Se abre el diálogo de entrada (dirección, operador, contraseña) y después la
ventana: pestaña **Explorador** con la barra de consulta —misma sintaxis que la
tabla de arriba, `Enter` busca—, intervalo rápido o absoluto, histograma
apilado por nivel (clic en una barra hace zoom), facetas (clic filtra, Alt+clic
excluye), píldoras de cláusula, tabla con color por nivel y estado HTTP,
paginación de 100 en 100, detalle con **Campos** (cada uno con «filtrar»),
**JSON** (copiable) y **Relacionados** (misma petición y misma fuente a ±5 min),
botón «Resolver», «Resolver coincidentes» con confirmación, «Exportar CSV» a
fichero, «Guardar vista» y la lista de vistas en el lateral; el conmutador «En
vivo» repite la consulta cada 10 s. Pestaña **Métricas** con una tarjeta por
métrica y la serie de la elegida. La red va en un hilo aparte; la ventana no se
congela mientras el servicio contesta.

Sin pantalla —un servidor por SSH, la CI— la misma aplicación **vuelca capturas**
en vez de abrir ventana, entrando de verdad al servicio:

```bash
export SERENITY_AUDIT_PASSWORD='…'
bash scripts-agent-ai/audit-desktop-run.sh --url http://127.0.0.1:8790 --user admin --screenshot capturas/
```

Deja `01-explorador.png`, `02-consulta.png`, `03-relacionados.png` y
`04-metricas.png` a 1400×900, pintados con el mismo código que la ventana. Es
lo que hacen `make audit-desktop-test` (28 pruebas JUnit contra un servidor
falso; capturas en `desktop/target/screenshots`) y el trabajo `escritorio` de la
CI, que las publica como artefacto. `make audit-desktop-lint` pasa Checkstyle
con las mismas reglas que la API.

### Mirar el cuadro de mando en terminal

En otra consola, con el servicio en marcha:

```bash
export SERENITY_AUDIT_URL=http://127.0.0.1:8790
export SERENITY_AUDIT_USER=admin
export SERENITY_AUDIT_PASSWORD='…la del fichero de credenciales…'
make audit-rs-dashboard          # ANSI=1 para verlo con color
```

Se sale con Ctrl-C. Es solo lectura y sin teclado: leer teclas exigiría modo
crudo de terminal, y eso sin crates significa FFI `unsafe` contra libc, que en
esta crate está confinado a `db`. `make audit-rs-demo` dibuja la misma interfaz
con datos inventados, sin servicio ni puerto.

### Que la aplicación envíe señales

El módulo no lee la base de datos de la aplicación: es ella la que emite. Con
`SERENITY_AUDIT_ENDPOINT` y `SERENITY_AUDIT_INGEST_TOKEN` definidos —el mismo
token del servicio— la API activa el emisor; sin ellos se desactiva y lo dice en
el log. El intervalo se ajusta con `serenity.audit.metrics-interval-ms` (60000
por defecto).

Las señales entran por dos rutas con la cabecera `x-ingest-token`:

```bash
curl -X POST http://127.0.0.1:8790/ingest/metrics \
  -H "x-ingest-token: $TOKEN" -H 'Content-Type: application/json' \
  -d '[{"name":"http.requests","value":42,"unit":"1","host":"api-1"}]'
# → {"accepted":1,"received":1}   (201)

curl -X POST http://127.0.0.1:8790/ingest/incidents \
  -H "x-ingest-token: $TOKEN" -H 'Content-Type: application/json' \
  -d '[{"level":"ERROR","message":"Acceso anónimo a zona protegida","http_status":403}]'
```

`GET /health` contesta `{"status":"ok","schema":2}` sin autenticación. El cuadro
de mando dibuja nueve series fijadas en `dashboard::DEFAULT_SERIES`, que son
justo las que emite `TechMetricCollector` en la API; una métrica con otro nombre
se guarda igual, pero no aparece.

### Instalar la aplicación de escritorio (Windows, `.exe`)

Para el operador que no quiere JDK ni Maven: un instalador con todo dentro.
Cada release lleva adjunto `Serenity Auditoria-<versión>.exe` (y su `.sha256`),
generado por el trabajo `instalador-windows` de `.github/workflows/release.yml`
en un runner Windows. Instala en `Archivos de programa\Serenity Auditoria`
(carpeta elegible), crea la entrada del menú Inicio y la de «Aplicaciones
instaladas» con su desinstalador, y una versión nueva **sustituye** a la
anterior en vez de duplicarla (UUID de actualización fijo,
`7e2f3a1c-5b8d-4c6e-9f0a-2d4b6c8e0a13`; no cambiarlo nunca).

Cómo está hecho, sin herramientas ajenas al JDK:

| Paso | Herramienta | Qué produce |
|------|-------------|-------------|
| 1 | `mvn package` (`desktop/pom.xml`) | `audit-desktop-0.1.0.jar` |
| 2 | `jlink` | runtime Java de ~60 MB con solo `java.base`, `java.desktop`, `java.net.http`, `jdk.crypto.ec` (TLS 1.3) y `jdk.localedata` (locales `es`, `en`) |
| 3 | `jpackage --type exe` | el instalador: lanzador nativo + JAR + runtime, envueltos en un MSI de WiX 3 |

Generarlo a mano en Windows, con JDK 21 completo (Temurin o Microsoft; un JRE
no trae `jlink` ni `jpackage`), Maven y [WiX 3](https://github.com/wixtoolset/wix3/releases)
en el PATH:

```powershell
scripts\audit-desktop-installer.ps1                         # → desktop\target\installer\*.exe
scripts\audit-desktop-installer.ps1 -Tipo app-image         # solo la carpeta, sin WiX, para probar
```

El `.exe` **no se puede construir en Linux ni macOS**: `jpackage` solo empaqueta
para el sistema donde corre. La parte portátil de la cadena sí se ejecuta en
cualquier sitio —y en el trabajo `escritorio` de la CI en cada push— con
`make audit-desktop-package`, que deja en `desktop/target/package/` el JAR, el
runtime de `jlink` y dos lanzadores (`serenity-auditoria` y `.cmd`), y además
construye una imagen `jpackage --type app-image` con las mismas opciones base
que el instalador; así una opción inválida se detecta antes de llegar al runner
Windows. Necesita un JDK 21 con `jmods` (`JAVA_HOME`), que el portátil del
bundle no incluye.

El instalador **no va firmado**: sin certificado Authenticode, SmartScreen avisa
de «editor desconocido» la primera vez (Más información → Ejecutar de todas
formas). Cuando haya certificado, se firma el fichero resultante —no hay que
tocar el script—:

```powershell
signtool sign /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 /f certificado.pfx /p '…' "Serenity Auditoria-2.55.0.exe"
```

El icono (`desktop/packaging/icon.ico`, 16–256 px, y `icon.png`) lo dibuja
`desktop/packaging/IconMaker.java` con Java2D; se regenera con
`java packaging/IconMaker.java packaging` desde `desktop/`.

### En Windows

Los mismos pasos con la capa de PowerShell, desde la raíz del repositorio:

```powershell
scripts\audit-rs-build.ps1
scripts\audit-rs-serve.ps1 -Token 'un-token-largo-y-aleatorio'
scripts\audit-rs-dashboard.ps1
scripts\audit-desktop-build.ps1                          # Maven; deja un JAR ejecutable
scripts\audit-desktop-run.ps1 -Url http://127.0.0.1:8790 -Usuario admin
scripts\audit-desktop-installer.ps1                      # instalador .exe (JDK 21 completo + WiX 3)
```

Los scripts de escritorio en Windows compilan con Maven y el `desktop/pom.xml`
(mismas opciones de `javac`, mismo Checkstyle); en Linux se usa el JDK del
bundle directamente y el pom no interviene.

Windows 10 trae la política de ejecución en `Restricted`; una vez por usuario,
`Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` (ver `scripts/README.md`).

## Configuración

Todo llega por entorno; nada sensible se escribe en el repositorio.

Del servicio:

| Variable | Por defecto | Significado |
|----------|-------------|-------------|
| `SERENITY_AUDIT_DB` | `data/audit-rs.sqlite3` | Fichero de la base de datos del módulo |
| `SERENITY_AUDIT_BIND` | `127.0.0.1:8790` | Dirección y puerto en los que escucha |
| `SERENITY_AUDIT_INGEST_TOKEN` | *(obligatoria)* | Token con el que la aplicación presenta sus señales |
| `SERENITY_AUDIT_RETENTION_DAYS` | `30` | Días de historia conservados; `0` desactiva la purga |
| `SERENITY_AUDIT_CREDENTIALS` | `data/audit-rs-credentials.txt` | Dónde se escriben las credenciales del primer arranque |

Del cuadro de mando (`audit-rs dashboard`):

| Variable | Significado |
|----------|-------------|
| `SERENITY_AUDIT_URL` | Servicio al que se conecta; también vale como primer argumento |
| `SERENITY_AUDIT_USER` / `SERENITY_AUDIT_PASSWORD` | Credenciales técnicas, si no se piden por consola |

De las pruebas y del build:

| Variable | Significado |
|----------|-------------|
| `AUDIT_RS_STRICT` | Si está definida, los `make audit-rs-*` fallan en vez de saltarse cuando no hay toolchain (la CI la usa) |
| `SERENITY_AUDIT_TEST_MYSQL` | `equipo:puerto` de un servidor MySQL para activar `tests/mysql_en_vivo.rs` |
| `SERENITY_AUDIT_TEST_MYSQL_USER` / `_PASSWORD` / `_DATABASE` | Credenciales de ese servidor |

## Estado

Contado sobre lo que hay en el árbol, no sobre lo que se planeó: **303 pruebas
de librería** más **7 de integración**, repartidas así.

| Pieza | Estado | Pruebas |
|-------|--------|---------|
| Toolchain reproducible y verificado | hecho | — |
| Capa de datos (SQLite por FFI, transacciones, PRAGMAs) | hecho | 12 en `db` |
| Esquema y migraciones del almacén técnico | hecho | 7 en `schema` |
| Ingesta HTTP autenticada (la aplicación envía señales) | hecho | 50 en `server`, 18 en `http` |
| Operadores, hashes y sesiones propias | hecho | 12 en `auth`, 10 en `crypto` |
| Consultas de diagnóstico, correlación y retención | hecho | 28 en `store`, 8 en `service` |
| Lenguaje de consulta de la consola (`query`) | hecho | 15 en `query` |
| Consola web de exploración servida por el binario | hecho | 5 en `console` (+ rutas en `server`) |
| Aplicación gráfica de escritorio (`desktop/`, Java 21 + Swing) | hecho | 28 JUnit (cliente, JSON, formato, render headless, icono) |
| Cuadro de mando en el propio binario | hecho | 8 en `dashboard`, 74 en `ui` |
| Configuración, JSON y cliente HTTP propios | hecho | 13 en `config`, 14 en `json`, 6 en `client` |
| Cliente del protocolo MySQL | hecho | 22 + 7 contra servidor |
| Almacén sobre MySQL en vez de SQLite | **pendiente** | — |
| Retirada de la auditoría técnica de la API y de la SPA | hecho | — |

Cada pieza entra con sus pruebas y su commit; esta tabla se actualiza con ellos.

## Backend MySQL

`src/mysql.rs` habla el **protocolo de texto** de MySQL (COM_QUERY) sobre
`std::net::TcpStream`: tramas de tres bytes de longitud y uno de secuencia,
saludo v10, autenticación `mysql_native_password`, juego de resultados, enteros
y cadenas de longitud codificada, y paquetes OK/ERR/EOF. No cubre el protocolo
binario de sentencias preparadas, ni TLS, ni compresión, ni cambios de plugin a
mitad de sesión.

Solo `mysql_native_password`, que es lo que usan MariaDB y MySQL hasta 5.7.
MySQL 8 pide `caching_sha2_password` por defecto; contra ese servidor la
conexión falla con un error que lo dice en vez de intentarlo a medias, y
cambiarlo es un `ALTER USER` que decide quien despliega.

**Parámetros.** El protocolo de texto no liga parámetros: los valores viajan
dentro de la propia sentencia. `Conn::query_params` y `Conn::execute_params`
reciben `&[Value]` e interpolan literales, para que el escapado lo haga siempre
el mismo código probado y no cada llamada por su cuenta. `interpolate` **recorre**
la sentencia en vez de reemplazar, porque un `?` dentro de una cadena, de un
identificador entre acentos graves o de un comentario no es un marcador: un
reemplazo global habría dejado el marcador de verdad sin parámetro, y el fallo no
sería un error sino un dato mal guardado.

El escapado depende del `sql_mode`, y por eso se pregunta
(`SELECT @@sql_mode`, una vez por conexión, la primera vez que hace falta) en vez
de suponerlo: con `NO_BACKSLASH_ESCAPES` la barra invertida es un carácter
corriente y `'a\'` cierra la cadena, mientras que en el modo habitual la alarga y
se traga lo que venga después. Duplicar comillas y escapar barras a ciegas sería
seguro contra inyección en los dos modos, pero corrompería cada barra de los
datos en un servidor configurado así.

**Qué está verificado y contra qué.** Las piezas que dependen de la
especificación tienen pruebas de respuesta conocida: el cálculo de la
autenticación contra un vector obtenido aparte con `hashlib` de Python, los
cuatro vectores de SHA-1 de FIPS 180-4, los enteros de longitud codificada en
sus cuatro formas y el análisis del saludo. Además hay una prueba que levanta un
servidor de pega en un puerto local y comprueba que la respuesta de
autenticación continúa la secuencia del saludo — el fallo que corta la conexión
con `Expected seq(1) got seq(0)` y que ninguna prueba de trozos sueltos detecta.

El escapado tiene sus propias pruebas de respuesta conocida: un intento de
inyección completo, los caracteres de control, los dos `sql_mode`, comillas
duplicadas dentro de una cadena, y los tres tipos de comentario. Y contra el
servidor se comprueba **sobre el texto que cruzó la red**, no sobre lo que el
cliente cree haber escrito: el servidor de prueba devuelve la sentencia tal como
la recibió y la prueba compara esa cadena.

El recorrido completo está en `tests/mysql_en_vivo.rs` y **solo se ejecuta si
hay un servidor**: sin `SERENITY_AUDIT_TEST_MYSQL` las pruebas avisan por la
salida de error y se saltan, que es lo honesto. Contra un servidor que habla el
protocolo de verdad se comprueba la autenticación, un `SELECT`, los nombres de
columna, que un NULL no se confunde con una cadena vacía y que una contraseña
equivocada produce un error que dice que fue la autenticación.

Para levantarlo sin instalar MySQL sirve [`mysql-mimic`](https://pypi.org/project/mysql-mimic/),
que implementa el protocolo en Python. `tests/mysql_fixture.py` es un servidor
mínimo de esos, pensado para estas pruebas:

```bash
pip install mysql-mimic
python3 technical-audit-rs/tests/mysql_fixture.py &      # escucha en 127.0.0.1:13306

SERENITY_AUDIT_TEST_MYSQL=127.0.0.1:13306 \
SERENITY_AUDIT_TEST_MYSQL_USER=auditoria \
SERENITY_AUDIT_TEST_MYSQL_PASSWORD=clave-de-prueba \
  cargo test --test mysql_en_vivo
```

Conviene ser explícito sobre el límite: eso es un servidor que **implementa el
protocolo**, no MySQL. Valida el cliente; no valida el dialecto SQL, los tipos
de columna ni el comportamiento real de InnoDB, y nada de eso se ha comprobado
aquí.

## Estructura

```
technical-audit-rs/
├── Cargo.toml            # sin dependencias; lints fijados
├── rust-toolchain.toml   # Rust 1.88.0
├── build.rs              # resuelve y enlaza libsqlite3 en cada plataforma
├── examples/demo.rs      # cuadro de mando con datos de ejemplo
├── tests/
│   ├── mysql_en_vivo.rs  # integración opcional contra un servidor MySQL
│   └── mysql_fixture.py  # servidor de prueba (mysql-mimic) para esas pruebas
├── desktop/              # aplicación gráfica de escritorio (Java 21 + Swing, sin dependencias)
│   ├── packaging/        # icono del instalador (IconMaker.java → icon.png, icon.ico)
│   ├── pom.xml           # solo para Windows y Maven; en Linux compila javac del bundle
│   └── src/main/java/com/serenity/audit/desktop/
│       ├── Main.java · MainWindow · MainPanel · LoginDialog     # arranque y ventana
│       ├── ExplorerPanel · IncidentTable · DetailPanel          # explorador
│       ├── HistogramPanel · SeriesPanel · MetricsPanel          # gráficas pintadas con Java2D
│       ├── AuditClient · Json · Model · TimeRange · Format      # cliente y dominio
│       └── Theme · Widgets · Async · Screenshot                 # tema, fábricas, hilo de red, PNG
└── src/                  # 14 800 líneas
    ├── lib.rs            # raíz de la biblioteca: módulos y error de arranque
    ├── main.rs           # binario delgado: servicio y cuadro de mando
    ├── config.rs         # configuración por entorno, validada
    ├── crypto.rs         # SHA-256, SHA-1, HMAC y PBKDF2 propios
    ├── json.rs           # análisis y emisión de JSON
    ├── http.rs           # servidor HTTP/1.1
    ├── client.rs         # cliente HTTP para el cuadro de mando
    ├── auth.rs           # operadores, hashes y sesiones
    ├── schema.rs         # esquema y migraciones del almacén
    ├── store.rs          # consultas de diagnóstico, correlación y retención
    ├── service.rs        # casos de uso entre el almacén y el HTTP
    ├── server.rs         # rutas del servicio
    ├── query.rs          # lenguaje de consulta de la consola (análisis y texto canónico)
    ├── console.rs        # manejadores del explorador: búsqueda, facetas, CSV, vistas
    ├── console/          # la consola web embebida: index.html, console.css, console.js
    ├── mysql.rs          # cliente del protocolo MySQL (opcional)
    ├── dashboard.rs      # cuadro de mando de solo lectura
    ├── ui/               # dibujo en terminal: pantallas, gráficos, tema, ANSI
    └── db/
        ├── mod.rs        # envoltura segura (lo único con `unsafe`)
        └── ffi.rs        # declaraciones de la C API de SQLite
```
