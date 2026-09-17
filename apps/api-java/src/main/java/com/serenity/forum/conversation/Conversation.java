package com.serenity.forum.conversation;

import com.serenity.forum.audit.AuditableEntity;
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
import org.hibernate.envers.Audited;
import org.hibernate.envers.NotAudited;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.PrePersist;

/**
 * A private exchange between two or more members. Only the participants can
 * read it: not even the staff team sees the contents, mirroring XenForo
 * conversations.
 */
@Audited
@Entity
@Table(name = "conversations")
public class Conversation extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @NotAudited
    @Column(name = "public_key", nullable = false, unique = true, length = 36)
    private String publicKey;

    @Column(nullable = false, length = 150)
    private String title;

    /** Who opened the conversation. The audit trail keeps its own `created_by`. */
    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "created_by_id", nullable = false)
    private ForumUser creator;

    @NotAudited
    @Column(nullable = false)
    private Instant lastMessageAt = Instant.now();

    public Conversation() {
        // JPA constructor.
    }

    public Conversation(String title, ForumUser creator, Instant createdAt) {
        this.title = title;
        this.creator = creator;
        setCreatedAt(createdAt);
        this.lastMessageAt = createdAt;
    }

    public Long getId() {
        return id;
    }

    public String getPublicKey() {
        return publicKey;
    }

    /**
     * Generates the public identifier on first write; the V30 migration
     * backfills the conversations that already existed.
     */
    @PrePersist
    void assignPublicKey() {
        if (publicKey == null || publicKey.isBlank()) {
            publicKey = UUID.randomUUID().toString();
        }
    }

    public String getTitle() {
        return title;
    }

    public ForumUser getCreator() {
        return creator;
    }

    public Instant getLastMessageAt() {
        return lastMessageAt;
    }

    public void touch(Instant at) {
        this.lastMessageAt = at;
    }
}
