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
 * One member's like on a profile post, unique per member and post.
 */
@Entity
@Table(name = "profile_post_likes", uniqueConstraints = @UniqueConstraint(name = "uq_profile_post_like",
        columnNames = {"post_id", "user_id"}))
public class ProfilePostLike {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "post_id", nullable = false)
    private ProfilePost post;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private ForumUser user;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    public ProfilePostLike() {
        // JPA constructor.
    }

    public ProfilePostLike(ProfilePost post, ForumUser user, Instant createdAt) {
        this.post = post;
        this.user = user;
        this.createdAt = createdAt;
    }

    public ProfilePost getPost() {
        return post;
    }

    public ForumUser getUser() {
        return user;
    }
}
