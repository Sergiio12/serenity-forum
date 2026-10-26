# API Java: diagnóstico y recuperación del arranque

## `Schema-validation: missing table [event_journal]`

### Causa y alcance

Flyway crea `event_journal` en V29 y la elimina deliberadamente en V35.
También elimina `system_logs` en V34. Sus entidades, repositorios y servicios
ya no están en las fuentes actuales. La auditoría funcional sigue en
`audit_log`, `moderation_log` y las revisiones de Envers; los incidentes técnicos
se envían al servicio externo cuando está configurado.

Una compilación incremental puede dejar `.class` de fuentes eliminadas dentro
de `target/classes`. Spring e Hibernate exploran el **classpath**, no las fuentes:
una entidad residual basta para exigir una tabla que Flyway ha retirado correctamente.
Recompilar las fuentes existentes no garantiza eliminar esas clases huérfanas.
Los recursos copiados (incluidas migraciones) también pueden quedar obsoletos.

El fallo de `EntityManagerFactory` provoca en cascada los errores de repositorios,
filtro JWT, configuración de seguridad y Tomcat. Los avisos de hilos de H2/Hikari
se producen durante ese arranque abortado; el log muestra después el cierre del
pool. No justifican cambiar la configuración de seguridad ni de conexiones.
Los mensajes informativos sobre JTA y datos de conexión `undefined/unknown`
no son el error que impide arrancar.

**Versión analizada:** `desarrollo` en el commit `75f7eab` (2.72.0), con
las 39 migraciones del reporte. V36 añade `post_id` a notificaciones y su sombra;
V37 añade `awaiting_review` a hilos y su sombra y ajusta contadores; V38 crea
`tag_watches`; V39 amplía el tipo de notificación en su sombra. Ninguna vuelve
a usar `event_journal`. El arranque con todas las entidades actuales y
`ddl-auto: validate` pasa tanto desde cero como al actualizar un fichero H2 V35
a V39 y volver a abrirlo. Por tanto, no falta una migración para esa tabla.

Desde la versión 2.74, V40 añade `push_subscriptions` y su sombra de Envers
para Web Push. La tabla conserva los endpoints activos y la auditoría de
propiedad/ciclo de vida, pero no copia las claves del navegador a la sombra.
Desde la versión 2.75, V41 añade `tag_aliases`, que conserva sinónimos y slugs
antiguos sin duplicar las etiquetas canónicas. V42 añade la referencia opaca de
los avatares en `users`, V43 los agradecimientos independientes por mensaje,
V44 el calendario de eventos y V45 la wiki de recursos de texto plano por foro.
Una instalación actual debe aplicar V40–V45 antes de arrancar con
`ddl-auto: validate`; no se debe editar ni repetir ninguna migración histórica.

El perfil opcional `postgres` no intenta ejecutar estas sentencias H2 sobre un
servidor PostgreSQL: selecciona `db/migration-postgres`, que conserva las mismas
versiones y adapta solo la sintaxis incompatible. H2 sigue siendo el perfil por
defecto; en producción se combina `prod,postgres` con credenciales de entorno.

### Smoke test real de PostgreSQL

La suite normal continúa usando H2. El motor de producción lo comprueban
`PostgresSmokeTest` (migraciones, esquema y barrido de todos los GET) y
`PostgresWriteSmokeTest` (las escrituras, como cuatro historias: miembro, equipo
de moderación, administración y —desde la 2.166.0— seguridad de cuenta:
reautenticación, step-up, TOTP, llaves de acceso, cierre de otras sesiones y
restablecimiento por correo; cada paso debe responder 2xx) y
`PostgresConcurrencyTest` (ocho reacciones y ocho respuestas en el mismo instante:
los contadores deben quedar exactos, ADR 0045; y siete escrituras dobles del mismo
miembro —seguir, favorito, vigilar, agradecer, etiqueta, resumen, alta gemela— que
deben responder 409 y nunca 5xx, S-72), los tres
condicionados a `SERENITY_RUN_POSTGRES_TESTS`; desde la 2.104.3 forman parte
de `make check`. Piden la semilla de demostración con `@TestPropertySource`,
porque el perfil `postgres` ya no la siembra por defecto (S-68). Este smoke es la
única prueba que ve lo que H2 perdona: en la 2.165.0 destapó una inserción dentro
de una transacción de solo lectura que dejaba la exportación de datos en `500`
(S-67), así que no debe saltarse en el entorno del agente aunque el bundle de
dependencias haya que reponerlo (`postgresql` y `flyway-database-postgresql`):

```bash
make postgres-smoke          # servidor efímero (PostgreSQL 16 de bootstrap-tools.sh)
SERENITY_DB_URL=jdbc:postgresql://localhost:5432/serenity \
SERENITY_DB_USERNAME=serenity SERENITY_DB_PASSWORD=serenity \
make postgres-smoke          # contra un servidor propio
```

Antes que el smoke, `make postgres-migrate` (`scripts-agent-ai/postgres-migrate.sh`)
aplica las migraciones del dialecto con `psql`, una a una y cada una en su
transacción, en ese mismo PostgreSQL efímero (o en el de `PG_DSN`, que debe estar
vacío) y coteja `information_schema.columns` con lo que el texto promete
(`serenity_schema_map live`: tablas, columnas, tipo y nulabilidad, también en
las sombras `_aud`). No necesita JVM ni driver JDBC, así que funciona aunque el
paquete offline no traiga `postgresql`/`flyway-database-postgresql`; el smoke
añade después la validación de entidades y el recorrido de la API.

Sin servidor ni `SERENITY_DB_URL` el objetivo avisa y se salta; con
`TOOLS_STRICT=1` (la CI) faltar es fallar. El script
(`scripts-agent-ai/postgres-smoke.sh`) hace `initdb` en una carpeta temporal,
arranca PostgreSQL en un puerto libre de localhost, crea la base y la destruye al
salir. Necesita que el paquete offline traiga `postgresql` y
`flyway-database-postgresql` (ambos `runtime` en el pom); si no los trae, lo dice
y remite a regenerar la rama `ci/deps-cache`.

El smoke arranca el contexto Spring completo (las 56 migraciones del dialecto y
`ddl-auto: validate`), comprueba que `flyway_schema_history` tiene una fila por
fichero de `db/migration-postgres` —el número se lee del classpath, no se
escribe a mano— y que V27, V45 y V49 dejaron su huella; después recorre, por
HTTP, lo que se comporta distinto en PostgreSQL: registro, hilo con respuesta,
ánimo, búsqueda, ficha de miembro, notificaciones, **exportación de datos** (una
escritura dentro de una transacción de solo lectura, que H2 permite y PostgreSQL
no) y las colas de la consola. Por último barre **todas las rutas GET** que
Spring tiene registradas (93 hoy, leídas en tiempo de ejecución), como admin y
como miembro: ninguna puede terminar en 5xx. En la CI es el estado `PostgreSQL
16 (migraciones y recorrido real)`, con un contenedor de servicio y Maven.

Lo que ese smoke encontró la primera vez que corrió (2.104.3): la migración V27
del dialecto PostgreSQL usaba `ALTER COLUMN … RENAME TO` (grafía de H2), así que
**ningún despliegue sobre PostgreSQL podía pasar de V26** desde que se publicó;
y la exportación de datos devolvía 500 a quien nunca hubiera abierto Ajustes.
`make schema-parity` señala ahora esa grafía (y `SET NULL`, `AUTO_INCREMENT`,
`IDENTITY(…)`) en la carpeta PostgreSQL antes de llegar a un servidor.

No se ha inspeccionado el `target/` de la máquina del reporte: la presencia de
una entidad residual es el diagnóstico respaldado por la reproducción local,
no una observación directa de ese disco.

### Solución aplicada

El POM ejecuta `maven-clean-plugin:clean` en `initialize`, antes de copiar
recursos y compilar, limitado a:

- `${project.build.outputDirectory}` (normalmente `target/classes`);
- `${project.build.testOutputDirectory}` (normalmente `target/test-classes`);
- `target/maven-status` (estado incremental del compilador).

La configuración está dentro de esa ejecución: el comando explícito `mvn clean`
conserva su comportamiento normal. No se borran la base en `data/`, informes ni
JARs con la limpieza automática. El coste deliberado es recompilar las clases en
cada ciclo normal de build, en lugar de reutilizar un classpath potencialmente
obsoleto. Se aplica también a `mvn spring-boot:run`, que ejecuta hasta
`test-compile`, y a `mvn test`/`package`/`verify`. No afecta al arranque directo
con `java -jar`: ese comando exige un artefacto previamente reconstruido.

Se mantienen `ddl-auto: validate`, Flyway y todas las migraciones históricas sin
cambios. No se recrean tablas retiradas para satisfacer código obsoleto.

### Recuperación en Windows (CMD o PowerShell)

Detén la API y sitúate en **la versión de fuentes correspondiente a tu base**.
Conserva una copia de seguridad de `data/` con el proceso detenido. Después:

```text
cd apps\api-java
mvn clean spring-boot:run
```

La limpieza explícita sirve también antes de incorporar la corrección del POM.
Tras incorporarla, basta `mvn spring-boot:run`.

**No borres `data/serenity.mv.db`**, no cambies Hibernate a `update/create` y no
uses `flyway repair` como remedio a una clase residual. Si el error persiste tras
una reconstrucción limpia, revisa las entidades del classpath, los JARs añadidos
y la correspondencia de versiones antes de modificar la base.

### Advertencia del modelo Maven

`1 problem was encountered while building the effective model` es un aviso
separado. El resumen del reporte no muestra la propiedad/dependencia/plugin
responsable; no permite diagnosticarlo. Obtén el detalle con:

```text
mvn -e validate
```

Si aún no aparece, usa `mvn -X validate` y revisa el aviso concreto antes de
cambiar dependencias. No compartas logs de depuración sin revisar y eliminar
posibles secretos. No se atribuye esta advertencia a una causa no comprobada ni
se modifican versiones arbitrariamente para ocultarla.

## Verificación

- `SchemaStartupTest`: contexto real con Flyway y validación JPA, ausencia de
  las tablas retiradas y presencia de las tablas canónicas.
- Actualización de una base V33 a la versión actual: preserva una entrada de
  `audit_log`, retira las tablas obsoletas y una segunda migración no hace cambios.
- `PersistentSchemaStartupTest`: base H2 temporal en fichero con las opciones del
  arranque local; migración inicial hasta V35, entrada de auditoría preexistente,
  arranque real de Spring/Tomcat que aplica V36–V39, cierre y segundo arranque.
  Ambos validan las entidades, mantienen los datos y no recrean tablas retiradas.
- Suite Java completa: **421 pruebas superadas, ninguna omitida ni fallida**.
  Checkstyle sin infracciones. Ejecución mediante el bundle offline del proyecto.

Para comprobar específicamente la limpieza del ciclo Maven en una máquina con
Maven y acceso a sus plugins, crea un archivo marcador en `target/classes` y
otro en `target/test-classes`, ejecuta `mvn test -Dtest=SchemaStartupTest` y
comprueba que desaparecen ambos. Los datos de `data/` deben permanecer intactos.
La ejecución del plugin Maven no se pudo verificar en el entorno de esta
corrección: no tenía Maven y las descargas de Maven Central estaban bloqueadas;
la compilación, el arranque y las pruebas se ejecutaron con el bundle offline.
