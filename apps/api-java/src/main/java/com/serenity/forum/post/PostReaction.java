package com.serenity.forum.post;

import com.serenity.forum.user.ForumUser;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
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
 * One member's reaction to a message; unique per member and message, exactly
 * like the XenForo reaction system it mirrors.
 */
@Entity
@Table(name = "post_reactions", uniqueConstraints = @UniqueConstraint(name = "uq_reaction_user_post",
        columnNames = {"post_id", "user_id"}))
public class PostReaction {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "post_id", nullable = false)
    private Post post;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private ForumUser user;

    @Column(nullable = false, length = 20)
    @Enumerated(EnumType.STRING)
    private ReactionType type;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    public PostReaction() {
        // JPA constructor.
    }

    public PostReaction(Post post, ForumUser user, ReactionType type, Instant createdAt) {
        this.post = post;
        this.user = user;
        this.type = type;
        this.createdAt = createdAt;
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

    public ReactionType getType() {
        return type;
    }

    public void setType(ReactionType type) {
        this.type = type;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
