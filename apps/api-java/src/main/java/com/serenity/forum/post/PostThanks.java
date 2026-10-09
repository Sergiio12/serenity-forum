package com.serenity.forum.post;

import com.serenity.forum.audit.AuditableEntity;
import com.serenity.forum.user.ForumUser;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import java.time.Instant;

/**
 * One member's independent thanks on a message. Unlike a reaction, a thanks
 * never changes the member's reaction kind or its score.
 */
@Entity
@Table(name = "post_thanks", uniqueConstraints = @UniqueConstraint(name = "uq_thanks_user_post",
        columnNames = {"post_id", "user_id"}))
public class PostThanks extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "post_id", nullable = false)
    private Post post;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private ForumUser user;

    public PostThanks() {
        // JPA constructor.
    }

    public PostThanks(Post post, ForumUser user, Instant createdAt) {
        this.post = post;
        this.user = user;
        setCreatedAt(createdAt);
    }

    public Long getId() {
        return id;
    }

    public Post getPost() {
        return post;
    }

    public ForumUser getUser() {
        return user;
    }
}
