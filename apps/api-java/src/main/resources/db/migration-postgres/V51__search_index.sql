-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- V51 — Índice de búsqueda propio (ADR 0025).
--
-- Tabla invertida ligera, sin dependencias: una fila por término normalizado
-- (minúsculas, sin acentos, raíz de plural) y documento. Los hilos indexan
-- título, nombre del foro y etiquetas (con sus sinónimos); los mensajes, su
-- texto. `source` distingue de dónde salió el término en el hilo (1 título,
-- 2 etiqueta o sinónimo, 3 foro) para poder rehacer una sola fuente en bloque.
-- La visibilidad (borrado, cuarentena, revisión) NO se copia aquí: se resuelve
-- al consultar uniendo con las tablas de origen, para que el índice nunca
-- muestre lo que la fuente ya oculta. Las filas caen con su documento.

CREATE TABLE search_thread_terms (
    thread_id  BIGINT      NOT NULL,
    term       VARCHAR(40) NOT NULL,
    source     SMALLINT    NOT NULL,
    weight     SMALLINT    NOT NULL,
    CONSTRAINT pk_search_thread_terms PRIMARY KEY (thread_id, term, source),
    CONSTRAINT fk_search_thread_terms_thread FOREIGN KEY (thread_id) REFERENCES forum_threads (id) ON DELETE CASCADE
);

CREATE INDEX idx_search_thread_terms_term ON search_thread_terms (term);

CREATE TABLE search_post_terms (
    post_id  BIGINT      NOT NULL,
    term     VARCHAR(40) NOT NULL,
    weight   SMALLINT    NOT NULL,
    CONSTRAINT pk_search_post_terms PRIMARY KEY (post_id, term),
    CONSTRAINT fk_search_post_terms_post FOREIGN KEY (post_id) REFERENCES posts (id) ON DELETE CASCADE
);

CREATE INDEX idx_search_post_terms_term ON search_post_terms (term);

-- Una sola fila: con qué versión del analizador se construyó el índice y
-- cuándo. Si la versión del código cambia, el arranque lo reconstruye.
CREATE TABLE search_index_state (
    id                SMALLINT NOT NULL,
    analyzer_version  INTEGER  NOT NULL,
    rebuilt_at        TIMESTAMP WITH TIME ZONE NOT NULL,
    thread_count      BIGINT   NOT NULL,
    post_count        BIGINT   NOT NULL,
    CONSTRAINT pk_search_index_state PRIMARY KEY (id),
    CONSTRAINT ck_search_index_state_single CHECK (id = 1)
);
