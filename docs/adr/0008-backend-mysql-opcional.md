# ADR 0008 — Backend MySQL opcional y cliente de protocolo escrito a mano

- **Estado**: aceptada y ejecutada en parte (versión 2.32.0): el cliente existe y
  está verificado, incluida la interpolación de parámetros; el almacén sigue
  sobre SQLite.
- **Fecha**: 2026-09-21 (ampliada el mismo día con la decisión 3)
- **Decide**: cuatro cosas —(1) **MySQL no sustituye a SQLite**, es un backend
  opcional y SQLite sigue siendo el predeterminado; (2) **el cliente del
  protocolo se escribe en la propia crate**, sin driver externo; (3) **la
  interpolación de parámetros la hace un único sitio**, que pregunta el
  `sql_mode` en vez de suponerlo; (4) **lo que no se pueda verificar no se
  presenta como hecho**, y por eso el recorrido completo vive en pruebas que se
  activan solo cuando hay un servidor delante.

## Contexto

El módulo de auditoría técnica (`technical-audit-rs`) guarda sus datos en SQLite,
enlazado por FFI contra `libsqlite3` del sistema. Se pidió que usara MySQL.

Eso choca con dos cosas que el proyecto tiene por principio:

1. **La crate no descarga nada** (ADR 0002). Se compila con la red cortada, su
   superficie de suministro es cero y el binario de release no arrastra nada. Un
   driver de MySQL habría sido su primera dependencia externa, y de la peor
   clase: código que habla con un servidor por la red.
2. **Lo que se afirma, se verifica.** `CONTRIBUTING.md` exige comprobar lo que se
   entrega. Un almacén que no se ha podido poner contra su base de datos no se
   puede declarar funcionando.

Y hay un tercer dato que no es negociable: SQLite llega como biblioteca del
sistema, probada por otros durante veinte años. Un cliente de protocolo escrito
aquí lo mantiene quien mantiene esto. Esa asimetría de riesgo es el fondo de la
decisión.

## Decisiones

### 1. MySQL es opcional; SQLite sigue siendo el predeterminado

No se cambia el almacén por defecto. El motivo no es técnico sino de riesgo
comparado: sustituir una biblioteca madura del sistema por setecientas líneas de
protocolo escritas en casa es un intercambio en la dirección equivocada para el
camino que recorre todo el mundo. Quien necesite MySQL lo activa; quien no, no
paga el precio.

### 2. El protocolo se escribe a mano, sin driver

`src/mysql.rs` implementa el **protocolo de texto** (COM_QUERY) sobre
`std::net::TcpStream`: tramas, saludo v10, autenticación `mysql_native_password`,
juego de resultados, enteros y cadenas de longitud codificada, paquetes OK, ERR
y EOF. Es mucho código para lo que parece «conectarse a una base de datos», y
conviene decirlo en vez de disimularlo.

Límites explícitos, todos documentados en el módulo: sin protocolo binario de
sentencias preparadas, sin TLS, sin compresión, sin cambios de plugin a mitad de
sesión. Solo `mysql_native_password` —MariaDB y MySQL hasta 5.7—; contra MySQL 8
con `caching_sha2_password` la conexión falla con un error que dice qué plugin se
pidió y cuál se sabe responder. Cambiar eso es un `ALTER USER` que decide quien
despliega, no este código.

Para la autenticación hacía falta SHA-1, que entra en `crypto.rs` como
implementación de FIPS 180-4 §6.1.2 con los cuatro vectores oficiales en las
pruebas. Mismo criterio que SHA-256: un algoritmo escrito a mano se verifica
contra los vectores de quien lo especificó.

### 3. La interpolación la hace un único sitio, y pregunta el `sql_mode`

El protocolo de texto no liga parámetros, así que un backend MySQL tiene que
escribir los valores dentro de la sentencia. Eso convierte el escapado en el
punto de riesgo de todo el backend, y se trata como tal: `Value`, `literal` e
`interpolate` viven en un solo sitio, con pruebas de respuesta conocida, y las
llamadas pasan por `query_params`/`execute_params` en vez de componer SQL a mano.

`interpolate` recorre la sentencia en lugar de reemplazar `?`, porque dentro de
una cadena, de un identificador entre acentos graves o de un comentario un `?` no
es un marcador. El fallo que evita no es un error visible: es dejar el marcador
de verdad sin parámetro y guardar un dato mal.

El escapado correcto depende del `sql_mode` del servidor, así que se pregunta
(`SELECT @@sql_mode`, una vez por conexión y la primera vez que hace falta) en
vez de suponerlo. Con `NO_BACKSLASH_ESCAPES` la barra invertida no escapa nada y
`'a\'` cierra la cadena; en el modo habitual la alarga y se traga lo que venga
detrás, marcador incluido. Hay una prueba para cada lado, porque la diferencia no
se ve mirando el código.

### 4. Las pruebas dicen lo que comprobaron de verdad

Dos capas:

- **Pruebas de respuesta conocida** sobre las piezas que dependen de la
  especificación: el cálculo de la autenticación contra un vector obtenido aparte
  con `hashlib`, los vectores de SHA-1, los enteros de longitud codificada en sus
  cuatro formas, el análisis del saludo.
- **Un interlocutor.** Una prueba levanta un servidor de pega en un puerto local,
  saluda y anota con qué secuencia responde el cliente. No necesita nada
  instalado y cubre lo único que los trozos sueltos no pueden: el diálogo.

El recorrido completo está en `tests/mysql_en_vivo.rs` y **solo corre si hay
servidor** (`SERENITY_AUDIT_TEST_MYSQL`). Sin esa variable las pruebas avisan por
stderr y se saltan. Se prefirió eso a un test que simula el servidor dentro del
propio proceso: un test que finge comprobar algo es peor que uno que admite que
no lo comprobó.

`tests/mysql_fixture.py` entra en el repositorio para que cualquiera pueda
repetirlo. Usa [`mysql-mimic`](https://pypi.org/project/mysql-mimic/), que
implementa el protocolo en Python puro. **No es MySQL**: valida el cliente, no el
dialecto SQL, ni los tipos de columna, ni InnoDB. Esa frontera queda dicha donde
corresponde en vez de dejarse implícita.

## Consecuencias

**Lo que se ganó.** El cliente existe, no arrastra dependencias y está probado
contra algo que habla el protocolo. Hablar con un servidor de verdad sacó tres
defectos que las pruebas de unidad no veían: la respuesta de autenticación se
enviaba con la secuencia equivocada —y el fallo se leía como unas credenciales
malas—; el primer paquete de un juego de resultados pasaba por el comprobador de
la respuesta de autenticación, así que **un `SELECT` de una sola columna
fallaba**; y la longitud de la segunda parte de la sal quedaba fijada a una
constante por un `.min(13)` de más. Los tres están corregidos.

**Lo que se paga.** Setecientas ocho líneas de protocolo que mantener. Cada
cambio de versión del servidor o de configuración de autenticación puede tocar
aquí, y no hay comunidad detrás que lo haga por nosotros. Es el precio de la
regla de las cero dependencias, y se asume a sabiendas.

**Lo que se ganó después.** La capa de parámetros, que era el punto de riesgo del
backend: el escapado está escrito una vez, probado con vectores y contra un
servidor, y quien escriba el almacén no tiene que volver a pensarlo.

**Lo que queda abierto.** El almacén. `db::Db` expone veinte métodos del modelo
SQLite —`prepare`, `step`, `column_*`, PRAGMAs, WAL—, `store.rs` tiene veintidós
sentencias y seis módulos dependen de ello. Pasar eso a MySQL es una operación
grande que exige decidir antes el seam: o una capa de abstracción sobre los dos
backends, o un almacén distinto por backend. Ninguna de las dos se ha tomado;
esta ADR no las prejuzga.

## Alternativas descartadas

| Alternativa | Por qué no |
|---|---|
| Añadir un driver de MySQL como dependencia | Rompe la regla de las cero dependencias (ADR 0002) justo con la superficie más delicada: código de red contra un servidor. |
| Cambiar SQLite por MySQL como único backend | Sustituye una biblioteca madura del sistema por protocolo escrito en casa en el camino que recorre todo el mundo, sin poder verificar el dialecto aquí. |
| Entregar el cliente sin verificarlo contra un servidor | Habría salido con los tres defectos que se describen arriba, y el primero se habría diagnosticado como un problema de credenciales. |
| Simular el servidor dentro de las pruebas de unidad | Un doble escrito por quien escribe el cliente comparte sus malentendidos. `mysql-mimic` no comparte ninguno: implementa el protocolo por su cuenta. |
