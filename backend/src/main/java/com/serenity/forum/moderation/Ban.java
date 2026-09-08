package com.serenity.forum.moderation;

import com.serenity.forum.user.ForumUser;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

import java.time.Instant;

/**
 * A suspension issued by a staff member. Permanent bans carry a null
 * {@code expiresAt}; lifted bans keep the history for the audit trail.
 */
@Entity
@Table(name = "bans")
public class Ban {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id")
    private ForumUser user;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "issued_by_id")
    private ForumUser issuedBy;

    @Column(nullable = false, length = 400)
    private String reason;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    @Column
    private Instant expiresAt;

    @Column
    private Instant liftedAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "lifted_by_id")
    private ForumUser liftedBy;

    @Column(length = 400)
    private String liftNote;

    public Long getId() {
        return id;
    }

    public ForumUser getUser() {
        return user;
    }

    public void setUser(ForumUser user) {
        this.user = user;
    }

    public ForumUser getIssuedBy() {
        return issuedBy;
    }

    public void setIssuedBy(ForumUser issuedBy) {
        this.issuedBy = issuedBy;
    }

    public String getReason() {
        return reason;
    }

    public void setReason(String reason) {
        this.reason = reason;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public Instant getExpiresAt() {
        return expiresAt;
    }

    public void setExpiresAt(Instant expiresAt) {
        this.expiresAt = expiresAt;
    }

    public Instant getLiftedAt() {
        return liftedAt;
    }

    public void setLiftedAt(Instant liftedAt) {
        this.liftedAt = liftedAt;
    }

    public ForumUser getLiftedBy() {
        return liftedBy;
    }

    public void setLiftedBy(ForumUser liftedBy) {
        this.liftedBy = liftedBy;
    }

    public String getLiftNote() {
        return liftNote;
    }

    public void setLiftNote(String liftNote) {
        this.liftNote = liftNote;
    }

    /**
     * True while the ban still forbids the account, either permanently or by clock.
     */
    public boolean isActive(Instant now) {
        return liftedAt == null && (expiresAt == null || expiresAt.isAfter(now));
    }
}
