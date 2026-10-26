# ADR 0045 — Contadores desnormalizados: bloqueo de fila en un orden fijo

**Estado:** aceptada · **Fecha:** 2026-10-26 · **Versión:** 2.168.0

## Contexto

El foro guarda cuatro contadores desnormalizados para no recontar en cada listado:
`posts.like_count`, `users.likes_received`, `forum_threads.reply_count` y `users.post_count`
(y `like_count` en las publicaciones y comentarios del muro). Todos se movían en memoria con
el patrón «leer, sumar uno, escribir» (`setReplyCount(getReplyCount() + 1)`), y el valor se
persistía al cerrar la transacción.

La suite corre sobre H2 y atiende una petición cada vez, así que ese patrón nunca perdió nada
en las pruebas. PostgreSQL atiende las peticiones en paralelo con `READ COMMITTED`: dos
transacciones leen el mismo valor, cada una escribe «el que leyó más uno», y gana la última.
`PostgresConcurrencyTest` lo demostró en la pasada 79 de la auditoría (S-71): ocho respuestas
simultáneas a un hilo dejaban `reply_count = 1`. El número de respuestas de un hilo, las
reacciones recibidas de un miembro (de las que dependen la clasificación y los trofeos) y su
número de mensajes se desviaban en silencio en el motor de producción.

Restricciones: sin dependencias nuevas; sin migración (no se añade `@Version`, que convertiría
la carrera en un error 409 para la persona y exigiría reintentos en la SPA); mismo
comportamiento en H2 y en PostgreSQL; sin reescribir los servicios.

## Decisión

1. **La fila se bloquea antes de leer el contador** (`SELECT … FOR UPDATE`,
   `LockModeType.PESSIMISTIC_WRITE`) y queda bloqueada hasta el *commit*. Las peticiones
   simultáneas hacen cola en la fila en vez de pisarse: la segunda lee el valor que dejó la
   primera.
2. **El bloqueo se toma en la primera carga de la entidad dentro de la transacción**
   (`findByIdForUpdate`, `findByUsernameForUpdate`, `requireUserForUpdate`,
   `requireThreadForUpdate`). Un bloqueo tomado después de cargar no sirve: Hibernate no
   refresca una entidad que ya tiene en contexto, y el contador en memoria seguiría siendo el
   viejo. Donde la entidad llega ya cargada (borrado de mensajes, liberación de la cuarentena),
   `common/RowLocks.lock(...)` la **relee bajo el bloqueo** (`refresh` con `PESSIMISTIC_WRITE`),
   lo que también inicializa un *proxy* perezoso con el estado de la fila bloqueada.
3. **Orden fijo de bloqueo: mensaje → hilo → miembro.** Reaccionar bloquea el mensaje y luego
   a su autor; responder, el hilo y luego al autor; borrar, el mensaje, el hilo y el autor;
   liberar de la cuarentena, el hilo y el autor. Ninguna escritura de contador toma un miembro
   antes que un contenido, así que dos de ellas no pueden esperarse mutuamente.
4. **Alcance acotado a las escrituras de contadores.** Las lecturas, el resto de escrituras y
   las entidades sin contador no bloquean nada. Las relaciones del mensaje bloqueado quedan
   perezosas a propósito, para que el autor pueda bloquearse después con estado fresco.

## Alternativas descartadas

- **`UPDATE … SET n = n + 1` atómico.** Correcto por sí solo, pero Hibernate escribe todas las
  columnas de una entidad sucia: cualquier otro cambio en la misma transacción (los puntos de
  trofeo del autor, por ejemplo) volvería a escribir el contador viejo que tenía en memoria y
  desharía el incremento. Exigiría `@DynamicUpdate` en las entidades y seguiría dejando los
  trofeos decidiéndose con un valor atrasado.
- **Bloqueo optimista (`@Version`).** Migración en cuatro tablas, un 409 para la persona que
  reaccionó un milisegundo tarde y reintentos en la SPA, para una operación que no tiene
  conflicto de negocio: ambas reacciones deben contar.
- **Recontar en vez de sumar.** La misma carrera: cada transacción cuenta sin ver la fila que
  la otra aún no confirmó.

## Consecuencias

- `PostgresConcurrencyTest` (ocho reacciones y ocho respuestas en el mismo instante) forma
  parte de `make postgres-smoke`: contadores exactos o el smoke falla.
- Un hilo muy activo serializa sus respuestas en la fila del hilo durante la transacción de
  publicación (decenas de milisegundos). Para la escala del foro es imperceptible; si creciera,
  la vía sería mover el contador a un `UPDATE` atómico con `@DynamicUpdate`, no quitar el
  bloqueo.
- Quien añada un contador desnormalizado debe bloquear su fila en la primera carga y respetar
  el orden mensaje → hilo → miembro. Quedan sin bloqueo, por su baja concurrencia, la
  retención de una respuesta editada (`holdEditedReply`, que no puede releer un mensaje a medio
  editar) y las recuentas administrativas de `ThreadAdminService`, que recalculan desde las
  filas y no suman.
- Un bloqueo que el motor aborta (interbloqueo por un orden distinto al fijado, espera agotada)
  llega al cliente como `409` con `Retry-After: 1` y un WARN en el registro, no como 500
  (`RestExceptionHandler`, v2.169.0): la transacción no escribió nada y repetir la petición
  es seguro. El mismo manejador cubre el duplicado simultáneo que detiene una restricción única
  (S-72).
