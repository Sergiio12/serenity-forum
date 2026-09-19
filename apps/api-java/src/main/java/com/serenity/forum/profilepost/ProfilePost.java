package com.serenity.forum.profilepost;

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
import org.hibernate.annotations.SQLRestriction;
import org.hibernate.envers.Audited;
import org.hibernate.envers.NotAudited;

import java.time.Instant;
import java.util.UUID;

import jakarta.persistence.PrePersist;

/**
 * A short public message a member leaves on another member's profile wall
 * (XenForo style profile post).
 */
@Audited
@Entity
@SQLRestriction("deleted = false")
@Table(name = "profile_posts")
public class ProfilePost extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "owner_id", nullable = false)
    private ForumUser owner;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "author_id", nullable = false)
    private ForumUser author;

    @Column(nullable = false, length = 1000)
    private String body;

    @NotAudited
    @Column(nullable = false)
    private long likeCount = 0;

    @NotAudited
    @Column(name = "public_key", nullable = false, unique = true, length = 36)
    private String publicKey;

    public ProfilePost() {
        // JPA constructor.
    }

    public ProfilePost(ForumUser owner, ForumUser author, String body, Instant createdAt) {
        this.owner = owner;
        this.author = author;
        this.body = body;
        setCreatedAt(createdAt);
    }

    public Long getId() {
        return id;
    }

    public String getPublicKey() {
        return publicKey;
    }

    /**
     * Generates the public identifier on first write; the V32 migration
     * backfills the rows that already existed.
     */
    @PrePersist
    void assignPublicKey() {
        if (publicKey == null || publicKey.isBlank()) {
            publicKey = UUID.randomUUID().toString();
        }
    }

    public ForumUser getOwner() {
        return owner;
    }

    public ForumUser getAuthor() {
        return author;
    }

    public String getBody() {
        return body;
    }

    public void setBody(String body) {
        this.body = body;
    }

    public long getLikeCount() {
        return likeCount;
    }

    public void setLikeCount(long likeCount) {
        this.likeCount = likeCount;
    }

}
