package com.serenity.forum.profilepost;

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
import jakarta.persistence.UniqueConstraint;

import java.time.Instant;

/**
 * One member's like on a profile post comment, unique per member and comment.
 */
@Entity
@Table(name = "profile_post_comment_likes", uniqueConstraints = @UniqueConstraint(name = "uq_profile_comment_like",
        columnNames = {"comment_id", "user_id"}))
public class ProfilePostCommentLike {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "comment_id", nullable = false)
    private ProfilePostComment comment;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private ForumUser user;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    public ProfilePostCommentLike() {
        // JPA constructor.
    }

    public ProfilePostCommentLike(ProfilePostComment comment, ForumUser user, Instant createdAt) {
        this.comment = comment;
        this.user = user;
        this.createdAt = createdAt;
    }

    public ProfilePostComment getComment() {
        return comment;
    }

    public ForumUser getUser() {
        return user;
    }
}
