package com.serenity.forum.audit;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.envers.RevisionEntity;
import org.hibernate.envers.RevisionNumber;
import org.hibernate.envers.RevisionTimestamp;

/**
 * One revision of the history: the instant a set of audited rows changed and who
 * was behind it.
 *
 * <p>Envers writes one of these per transaction that touches audited content, and
 * every {@code _aud} row points at it. Carrying the actor here is what makes the
 * history answer «who wrote this version» without inventing it afterwards: the
 * audit columns of a row only remember the last hand, while the revisions remember
 * all of them (ADR 0006, decision 4).</p>
 *
 * <p>The username is kept next to the identifier on purpose —denormalised—. A
 * revision is a historical record: if the member is renamed the revision must keep
 * the name that was in use when it happened, and reading the history should not
 * depend on the users table still having the row.</p>
 */
@Entity
@Table(name = "revinfo")
@RevisionEntity(AuditRevisionListener.class)
public class AuditRevision {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @RevisionNumber
    @Column(name = "rev")
    private long id;

    @RevisionTimestamp
    @Column(name = "revtimestamp", nullable = false)
    private long timestamp;

    /** Identifier of the member behind the revision; {@code null} for system writes. */
    @Column(name = "member_id")
    private Long memberId;

    /** Name of that member at the time, or {@code sistema} when there was none. */
    @Column(name = "username", length = 20, nullable = false)
    private String username = AuditActors.SYSTEM;

    public long getId() {
        return id;
    }

    public void setId(long id) {
        this.id = id;
    }

    public long getTimestamp() {
        return timestamp;
    }

    public void setTimestamp(long timestamp) {
        this.timestamp = timestamp;
    }

    public Long getMemberId() {
        return memberId;
    }

    public void setMemberId(Long memberId) {
        this.memberId = memberId;
    }

    public String getUsername() {
        return username;
    }

    public void setUsername(String username) {
        this.username = username;
    }
}
