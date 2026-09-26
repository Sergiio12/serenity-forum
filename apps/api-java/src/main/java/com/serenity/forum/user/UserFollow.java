package com.serenity.forum.user;

import com.serenity.forum.audit.AuditableEntity;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/**
 * Edge of the social graph: one member following another's activity,
 * exactly like XenForo's follower system.
 */
@Entity
@Table(name = "user_follows", uniqueConstraints = @UniqueConstraint(columnNames = {"follower_id", "followed_id"}))
public class UserFollow extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "follower_id")
    private ForumUser follower;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "followed_id")
    private ForumUser followed;

    public Long getId() {
        return id;
    }

    public ForumUser getFollower() {
        return follower;
    }

    public void setFollower(ForumUser follower) {
        this.follower = follower;
    }

    public ForumUser getFollowed() {
        return followed;
    }

    public void setFollowed(ForumUser followed) {
        this.followed = followed;
    }

}
