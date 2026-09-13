package com.serenity.forum.access;

import com.serenity.forum.audit.AuditableEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.envers.Audited;

import java.time.Instant;

/**
 * A single-use registration code. When the board runs in private mode the
 * administration hands these codes to the people it authorizes, and only
 * holders of a live code can create an account.
 */
@Audited
@Entity
@Table(name = "invite_codes")
public class InviteCode extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true, length = 32)
    private String code;

    /** Free-text hint of who the code was minted for. */
    @Column(length = 200)
    private String note;

    /**
     * Username of the administrator who minted the code. Lives in its own column
     * ({@code created_by_name}) because {@code created_by} is the identifier of the
     * audit trail, common to every table.
     */
    @Column(name = "created_by_name", nullable = false, length = 20)
    private String createdByName;

    @Column(name = "expires_at")
    private Instant expiresAt;

    @Column(name = "used_by", length = 20)
    private String usedBy;

    @Column(name = "used_at")
    private Instant usedAt;

    @Column(nullable = false)
    private boolean revoked = false;

    public InviteCode() {
        // JPA requires the no-arg constructor.
    }

    public InviteCode(String code, String note, String createdByName, Instant expiresAt) {
        this.code = code;
        this.note = note;
        this.createdByName = createdByName;
        this.expiresAt = expiresAt;
    }

    /**
     * Whether the code can still be redeemed right now.
     */
    public boolean isUsable() {
        return !revoked && usedBy == null && (expiresAt == null || expiresAt.isAfter(Instant.now()));
    }

    public Long getId() {
        return id;
    }

    public String getCode() {
        return code;
    }

    public String getNote() {
        return note;
    }

    public String getCreatedByName() {
        return createdByName;
    }

    public Instant getExpiresAt() {
        return expiresAt;
    }

    public String getUsedBy() {
        return usedBy;
    }

    public Instant getUsedAt() {
        return usedAt;
    }

    public boolean isRevoked() {
        return revoked;
    }

    public void setRevoked(boolean revoked) {
        this.revoked = revoked;
    }

    public void markUsed(String username) {
        this.usedBy = username;
        this.usedAt = Instant.now();
    }
}
