-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- V37 — Un hilo cuyo arranque sigue en cuarentena no existe aún para la comunidad.
--
-- La cuarentena retenía el primer mensaje, pero el hilo nacía visible: salía en
-- su foro, en «tendencias» y en la portada, y quien lo abría encontraba un hilo
-- sin ningún mensaje. La marca `awaiting_review` acompaña al hilo mientras su
-- mensaje de apertura espera veredicto: los listados la excluyen y el detalle
-- solo se abre a su autor y al equipo. Se apaga al aprobar; rechazar ya
-- eliminaba el hilo con su único mensaje.
--
-- Los contadores pasan a contar únicamente lo que la comunidad puede leer:
-- `reply_count` no incluye respuestas retenidas ni borradas y `post_count` no
-- incluye mensajes retenidos ni borrados (el umbral anti-spam se mide sobre
-- mensajes aprobados, no sobre intentos). Las dos sentencias siguientes
-- realinean lo que la regla anterior había contado de más.

ALTER TABLE forum_threads ADD COLUMN awaiting_review BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE forum_threads_aud ADD COLUMN awaiting_review BOOLEAN;

-- Solo los hilos que hoy no tienen ningún mensaje legible: un hilo que ya
-- recibió respuestas públicas mientras su arranque esperaba (la regla anterior
-- lo permitía) sigue siendo público, y su arranque seguirá retenido hasta que
-- el equipo lo revise.
UPDATE forum_threads t SET awaiting_review = TRUE
WHERE t.deleted = FALSE
  AND NOT EXISTS (SELECT 1 FROM posts p WHERE p.thread_id = t.id AND p.deleted = FALSE AND p.quarantined = FALSE)
  AND EXISTS (SELECT 1 FROM posts p WHERE p.thread_id = t.id AND p.deleted = FALSE AND p.quarantined = TRUE);

UPDATE forum_threads t SET reply_count = GREATEST(0,
    (SELECT COUNT(*) FROM posts p WHERE p.thread_id = t.id AND p.deleted = FALSE AND p.quarantined = FALSE) - 1);

UPDATE users u SET post_count =
    (SELECT COUNT(*) FROM posts p JOIN forum_threads t ON t.id = p.thread_id
     WHERE p.author_id = u.id AND p.deleted = FALSE AND p.quarantined = FALSE AND t.deleted = FALSE);
