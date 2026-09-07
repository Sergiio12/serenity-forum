package com.serenity.forum.access;

import org.springframework.data.jpa.repository.JpaRepository;

/**
 * Stored security events, newest first for the administration review.
 */
public interface AuditEntryRepository extends JpaRepository<AuditEntry, Long> {
}
