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
 * A threaded reply to a profile wall post (XenForo profile post comment).
 * Comments can be liked on their own, exactly like the wall post above them.
 */
@Audited
@Entity
@SQLRestriction("deleted = false")
@Table(name = "profile_post_comments")
public class ProfilePostComment extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "post_id", nullable = false)
    private ProfilePost post;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "author_id", nullable = false)
    private ForumUser author;

    @Column(nullable = false, length = 500)
    private String body;

    @NotAudited
    @Column(nullable = false)
    private long likeCount = 0;

    @NotAudited
    @Column(name = "public_key", nullable = false, unique = true, length = 36)
    private String publicKey;

    public ProfilePostComment() {
        // JPA constructor.
    }

    public ProfilePostComment(ProfilePost post, ForumUser author, String body, Instant createdAt) {
        this.post = post;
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

    public ProfilePost getPost() {
        return post;
    }

    public ForumUser getAuthor() {
        return author;
    }

    public String getBody() {
        return body;
    }

    public long getLikeCount() {
        return likeCount;
    }

    public void setLikeCount(long likeCount) {
        this.likeCount = likeCount;
    }

}
