package com.serenity.forum.audit;

import org.hibernate.envers.RevisionListener;

/**
 * Stamps who is behind a revision.
 *
 * <p>Envers calls this once per revision, before writing it, and it is not a Spring
 * bean —Hibernate builds it—, so the actor is read from the security context the
 * same way {@link AuditableEntity} reads it: {@link AuditActors} finds the member in
 * the principal the authentication filter already loaded, which costs no query.</p>
 *
 * <p>An empty context means the system: the demonstration seed, a maintenance task,
 * a Flyway backfill. Those revisions are stamped {@code sistema} rather than left
 * blank, because the column is not nullable and «nobody» is a fact worth writing
 * down.</p>
 */
public class AuditRevisionListener implements RevisionListener {

    @Override
    public void newRevision(Object revisionEntity) {
        if (revisionEntity instanceof AuditRevision revision) {
            revision.setMemberId(AuditActors.currentOrNull());
            revision.setUsername(AuditActors.currentUsername().orElse(AuditActors.SYSTEM));
        }
    }
}
