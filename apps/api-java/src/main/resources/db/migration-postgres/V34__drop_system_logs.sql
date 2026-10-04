-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- Technical observability moves out of the application.
--
-- The forum no longer stores, queries or exposes its own technical incidents:
-- it emits them to the external audit service (technical-audit-rs) and forgets
-- them. This migration removes the storage side of that decision.
--
-- Two things are dropped, not one:
--
--   1. system_logs, the table the old SystemLogService wrote.
--   2. The 'system' channel rows of event_journal. Those were a second copy of
--      the same technical incidents — SystemLogService.record wrote both — so
--      leaving them would keep exactly the data this migration exists to remove.
--      "Not shown in the interface" is not "not stored".
--
-- What deliberately stays:
--
--   · event_journal itself, and its audit, security and moderation channels.
--     Those are functional records —who moderated what, who was refused entry—
--     not technical diagnostics, and the administration still reads them.
--   · audit_log and the Envers revisions, which answer "who deleted this".
--
-- This is a new migration rather than an edit of V24: a migration that already
-- ran on somebody's database cannot be rewritten without Flyway refusing to
-- start, and the history of what the schema was is worth keeping.

-- Decidida por el usuario: la aplicación deja de almacenar incidentes técnicos
-- y los emite al servicio de auditoría. No hay respaldo aquí porque la copia
-- autorizada de esos datos pasa a vivir en technical-audit-rs, con su propia
-- retención. La marca de la línea siguiente exime al auditor en este punto y
-- solo en este punto.
DROP TABLE system_logs; -- guard:allow destructive-migration

-- El WHERE es el canal 'system' y solo ese: audit, security y moderation son
-- registros funcionales y se quedan.
DELETE FROM event_journal WHERE channel = 'system'; -- guard:allow destructive-migration
