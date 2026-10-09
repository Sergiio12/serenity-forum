-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- Pausa de bienestar (opt-in, reversible): hasta cuándo el miembro ha pedido
-- silencio. Mientras quiet_until está en el futuro, las notificaciones
-- sociales (respuestas, menciones, reacciones, mensajes, seguidores…) se
-- guardan igual pero no se empujan en directo (SSE ni Web Push) y la SPA
-- esconde los contadores; los avisos de seguridad y moderación se entregan
-- siempre. Nula o pasada: comportamiento normal. Nada se borra al pausar
-- ni al reanudar.

ALTER TABLE user_settings ADD COLUMN quiet_until TIMESTAMP WITH TIME ZONE;
