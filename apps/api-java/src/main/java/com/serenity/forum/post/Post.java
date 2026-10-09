package com.serenity.forum.post;

import com.serenity.forum.audit.AuditableEntity;
import com.serenity.forum.thread.ForumThread;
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
import org.hibernate.annotations.SQLRestriction;
import org.hibernate.envers.Audited;
import org.hibernate.envers.NotAudited;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.PrePersist;

/**
 * A single message inside a thread. The first post of a thread holds its original content.
 */
@Audited
@Entity
@SQLRestriction("deleted = false")
@Table(name = "posts")
public class Post extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @NotAudited
    @Column(name = "public_key", nullable = false, unique = true, length = 36)
    private String publicKey;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "thread_id")
    private ForumThread thread;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "author_id")
    private ForumUser author;

    @Column(nullable = false, length = 20000)
    private String content;

    @NotAudited
    @Column(nullable = false)
    private int likeCount = 0;

    /** Denormalized number of independent thanks received by the message. */
    @NotAudited
    @Column(name = "thanks_count", nullable = false)
    private long thanksCount = 0;

    @Column(nullable = false)
    private boolean pinned = false;

    @Column
    private Instant pinnedAt;

    /** When set, the message is covered by a sensitive-content notice until revealed. */
    @Column(name = "sensitive_content", nullable = false)
    private boolean sensitiveContent = false;

    /** Anti-spam quarantine: hidden to the community until the staff approves it. */
    @Column(nullable = false)
    private boolean quarantined = false;

    @Column(name = "edit_count", nullable = false)
    private int editCount = 0;

    @Column(name = "edit_reason", length = 200)
    private String editReason;

    public Long getId() {
        return id;
    }

    public String getPublicKey() {
        return publicKey;
    }

    /**
     * Generates the public identifier on first write; the V31 migration
     * backfills the messages that already existed.
     */
    @PrePersist
    void assignPublicKey() {
        if (publicKey == null || publicKey.isBlank()) {
            publicKey = UUID.randomUUID().toString();
        }
    }

    public boolean isPinned() {
        return pinned;
    }

    public void setPinned(boolean pinned) {
        this.pinned = pinned;
    }

    public int getEditCount() {
        return editCount;
    }

    public void setEditCount(int editCount) {
        this.editCount = editCount;
    }

    public String getEditReason() {
        return editReason;
    }

    public void setEditReason(String editReason) {
        this.editReason = editReason;
    }

    public Instant getPinnedAt() {
        return pinnedAt;
    }

    public void setPinnedAt(Instant pinnedAt) {
        this.pinnedAt = pinnedAt;
    }

    public ForumThread getThread() {
        return thread;
    }

    public void setThread(ForumThread thread) {
        this.thread = thread;
    }

    public ForumUser getAuthor() {
        return author;
    }

    public void setAuthor(ForumUser author) {
        this.author = author;
    }

    public String getContent() {
        return content;
    }

    public void setContent(String content) {
        this.content = content;
    }

    public int getLikeCount() {
        return likeCount;
    }

    public void setLikeCount(int likeCount) {
        this.likeCount = likeCount;
    }

    public long getThanksCount() {
        return thanksCount;
    }

    public void setThanksCount(long thanksCount) {
        this.thanksCount = thanksCount;
    }

    public boolean isSensitiveContent() {
        return sensitiveContent;
    }

    public void setSensitiveContent(boolean sensitiveContent) {
        this.sensitiveContent = sensitiveContent;
    }

    public boolean isQuarantined() {
        return quarantined;
    }

    public void setQuarantined(boolean quarantined) {
        this.quarantined = quarantined;
    }
}
