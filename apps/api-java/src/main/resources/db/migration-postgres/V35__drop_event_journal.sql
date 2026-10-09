-- PostgreSQL profile: this migration mirrors the immutable H2 history.
-- Keep version and statement order aligned with db/migration/.

-- The unified event journal was a mirror, and mirrors are what go stale.
--
-- AuditService.record wrote every entry twice: once to audit_log and once to the
-- 'audit' channel here. ModerationService.log did the same with moderation_log and
-- the 'moderation' channel —its own comment called it a mirror. The 'security'
-- channel arrived through AuditService too, so it was already in audit_log.
-- Nothing read this table: its only window was the technical console removed in
-- V34, and the security tab of the administration reads audit_log.
--
-- So every fact here had a canonical copy elsewhere, and the copy nobody reads is
-- the one that quietly stops being true.
--
-- The one thing this table held that the others do not is the correlation
-- identifier, which is what ties every entry of a single request together. That
-- does not go with the table: AuditService now appends it to the audit detail as
-- "rid=…", reserving room for it before truncating so a long detail cannot push
-- it out. Dropping a duplicate is a saving; dropping traceability would not have
-- been.
--
-- Retention of audit_log is unchanged, and it is the table that now carries the
-- whole functional trail on its own.

DROP TABLE event_journal; -- guard:allow destructive-migration
