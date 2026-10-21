# ADR 0025 — Índice de búsqueda propio: tabla invertida ligera mantenida antes del commit

**Estado:** aceptada · **Fecha:** 2026-10-10 · **Versión:** 2.109.0

## Contexto

La búsqueda de hilos y mensajes era `LIKE '%q%'` en minúsculas sobre `forum_threads.title`,
`posts.content`, los títulos y slugs de etiquetas, sus sinónimos y el nombre del foro, fundida
en memoria y recortada a diez. Funcionaba y estaba probada, pero tenía cuatro límites que la
hoja de ruta (F1 💡 «índice de buscador propio») y el usuario fijaron como tercer paso de la
ronda actual: **no plegaba acentos** («ansiedad» no encontraba «Ansiedad» con tilde ni
«emoción» a «emociones»), **no entendía varias palabras** (la cadena entera tenía que aparecer
seguida), **no ordenaba por pertinencia** (siempre por actividad) y **recorría las tablas
enteras** en cada consulta, con un coste que crece con el foro y no con los resultados.

Las restricciones son las de siempre: sin dependencias nuevas (R27: nada de Lucene, Hibernate
Search ni un servicio aparte), los dos motores soportados (H2 y PostgreSQL, ADR 0020) con la
misma semántica, compatibilidad de la API (`/api/search` y sus filtros) y, sobre todo, que el
índice **nunca enseñe lo que la fuente oculta** (borrado lógico, cuarentena, revisión previa).

## Decisión

1. **Dos tablas invertidas y una de estado (V51).** `search_thread_terms(thread_id, term,
   source, weight)` y `search_post_terms(post_id, term, weight)`, con clave primaria por
   documento y término, índice por término y `ON DELETE CASCADE` desde su documento. El hilo
   indexa título, nombre de su foro, etiquetas (título y slug) y sinónimos; `source`
   (1 título, 2 etiqueta, 3 foro) permite rehacer una sola fuente en bloque. El mensaje indexa
   su texto con peso por frecuencia acotada (≤ 5); las fuentes de campo pesan 5 fijo.
   `search_index_state` guarda con qué versión del analizador se construyó y cuándo.
2. **Un analizador, dos lados.** `SearchAnalyzer` (sin estado, sin dependencias): minúsculas,
   NFD sin marcas (acentos y «ñ»), troceo por letras y dígitos, términos de 2 a 40
   caracteres, lista corta de palabras vacías del castellano y raíz ligera de plural (`-es`
   tras consonante, `-s` tras vocal, nunca en cifras). La única promesa es que documento y
   consulta pasan por lo mismo; `VERSION` sube cuando cambia la salida y el arranque
   reconstruye el índice si el guardado es de otra versión.
3. **El índice sigue a la transacción, no al código que escribe.** `SearchIndexListener` es
   un oyente de Hibernate (`PostInsert/PostUpdate/PostDelete`) que anota, por sesión, los ids
   de hilos, mensajes, etiquetas y foros tocados —solo si cambió una propiedad indexada: un
   contador de vistas no reindexa— y los reescribe en la **misma conexión, después del
   *flush* y antes del commit** (`BeforeTransactionCompletionProcess`, el patrón de Envers).
   Un *rollback* se lleva el índice con lo demás; ningún servicio tiene que acordarse de
   llamar a nada; el sembrado de demo y las acciones de moderación quedan cubiertos igual.
   El cambio de nombre de un foro se rehace en SQL puro para todos sus hilos (`source = 3`);
   el de una etiqueta o un sinónimo reindexa los hilos que la llevan.
4. **Visibilidad y filtros, siempre desde la fuente.** `SearchIndexQuery` une el índice con
   `forum_threads`/`posts` en la propia consulta: `deleted`, `awaiting_review`,
   `quarantined`, foro, ventana temporal y autor se evalúan allí. El índice no copia ningún
   estado que pueda cambiar sin tocar el texto, así que nunca va por detrás de una retirada.
5. **Todas las palabras, el último como prefijo, pertinencia por defecto.** Un documento
   responde si tiene fila para cada término (`HAVING COUNT(DISTINCT CASE … END) = n`); el
   último término también vale como prefijo desde tres letras (la búsqueda escrita a medias ya
   responde). El total viaja en la misma sentencia (`COUNT(*) OVER ()`): una lectura por
   sección, página y total. `order=relevance` (nuevo, por defecto) suma pesos y desempata por
   actividad, de modo que una búsqueda de una palabra sigue leyéndose como antes;
   `newest`, `oldest` y `replies` se conservan tal cual.
6. **Reconstrucción por lotes, al arrancar y a mano.** `SearchIndexRebuilder` recorre
   `forum_threads` y `posts` por id en lotes de 200, cada lote en su transacción corta, y
   sustituye los documentos en el sitio (durante la reconstrucción se ve lo viejo de lo que
   falta, no el vacío). Corre al arrancar si el estado falta o es de otra versión y bajo
   demanda en `POST /api/admin/search/reindex` (ADMIN, 409 si ya hay una en marcha,
   `search_reindexed` en la pista, botón en Administración › Configuración).
7. **Los dos motores con el mismo SQL salvo el *upsert*.** `SearchSql` elige por el nombre
   del producto JDBC: `MERGE … KEY` en H2, `INSERT … ON CONFLICT DO UPDATE` en PostgreSQL.
   Todo lo demás (ventana, `FETCH FIRST`, `CASE`) es SQL que ambos leen igual; el *smoke*
   sobre PostgreSQL escribe, busca y reconstruye.

## Alternativas descartadas

- **`LIKE` con `unaccent`/`lower` indexados (PostgreSQL) o `pg_trgm`.** Resuelve acentos y
  prefijos en un motor y deja H2 —el de desarrollo y el de instalaciones pequeñas— con otra
  semántica; y los filtros por varias palabras siguen siendo recorridos completos.
- **Búsqueda a texto completo nativa (`tsvector` / `FULLTEXT` de H2).** Dos implementaciones
  distintas con dos diccionarios distintos y resultados distintos por motor; H2 además
  mantiene su índice con *triggers* propios difíciles de versionar con Flyway.
- **Lucene o Hibernate Search.** La respuesta canónica, y con diferencia la de mejor
  pertinencia; también una dependencia pesada, un directorio de índice fuera de la base de
  datos (otra cosa que copiar, restaurar y vigilar) y un ciclo de versiones propio. Para un
  foro de este tamaño, la tabla invertida cubre lo que se pedía sin nada de eso.
- **Indexar desde los servicios (`PostService`, `ThreadService`, `TagService`…).** Seis
  puntos de escritura hoy y los que vengan; el primero que se olvide deja el índice detrás
  sin que nada lo avise. El oyente de Hibernate ve todos, incluidos el sembrado y la
  moderación.
- **Indexar después del commit (evento de Spring).** Más sencillo de razonar, pero una caída
  entre el commit y la indexación deja el documento invisible hasta la siguiente
  reconstrucción, y una escritura concurrente puede adelantarse. Antes del commit, en la
  misma transacción, no hay ventana.
- **Copiar `deleted`/`quarantined` al índice.** Ahorraría el *join*; a cambio, cada acción de
  moderación tendría que tocar el índice y cualquier olvido enseñaría contenido retirado.
  Lo contrario de la prioridad de este foro.

## Consecuencias

- Tres tablas nuevas (V51) sin tabla `_aud`: el índice es derivable, no es dato propio; se
  reconstruye, no se audita. El esquema documentado (`docs/SCHEMA.md`) pasa a 55 tablas.
- `order=relevance` es el nuevo valor por defecto de `/api/search`; `newest` sigue
  aceptándose y la SPA lo ofrece junto a «Relevancia». Una consulta solo de palabras vacías
  devuelve vacío (antes `LIKE` encontraba «de» en cualquier parte).
- Las búsquedas por subcadena dentro de palabra ya no existen («mandar» no encuentra
  «mandarina» salvo como prefijo del último término); es el precio de un índice por términos
  y lo que hace cualquier buscador.
- El primer arranque tras la migración reconstruye el índice de forma síncrona en
  `ApplicationReadyEvent`: en el sembrado de pruebas tarda decenas de milisegundos; en una
  instalación con cientos de miles de mensajes, algunos segundos durante los cuales la API ya
  responde y la búsqueda ve lo indexado hasta el momento.
- Un cambio de nombre de etiqueta o sinónimo reindexa en la misma transacción todos los
  hilos que la llevan (lectura + borrado + inserciones por hilo): correcto y acotado para los
  tamaños de hoy, documentado como el primer sitio a mover a lotes si una etiqueta llegara a
  miles de hilos.
- El presupuesto de consultas de la búsqueda (`QueryBudgetTest`) medía hasta ahora una
  consulta sin resultados (un `%20` en la plantilla de MockMvc se codificaba dos veces); ahora
  mide una con seis coincidencias y queda en 11 sentencias para quien no ha entrado y 15 para
  un miembro, constantes con 3 y con 9 coincidencias.
