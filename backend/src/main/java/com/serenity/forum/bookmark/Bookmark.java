package com.serenity.forum.bookmark;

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
import jakarta.persistence.UniqueConstraint;

import java.time.Instant;

/**
 * A thread saved by a member so they can come back to it later. One bookmark
 * per member and thread.
 */
@Entity
@Table(name = "bookmarks", uniqueConstraints = @UniqueConstraint(name = "uq_bookmark_user_thread",
        columnNames = {"user_id", "thread_id"}))
public class Bookmark {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private ForumUser user;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "thread_id", nullable = false)
    private ForumThread thread;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    public Bookmark() {
        // JPA constructor.
    }

    public Bookmark(ForumUser user, ForumThread thread, Instant createdAt) {
        this.user = user;
        this.thread = thread;
        this.createdAt = createdAt;
    }

    public Long getId() {
        return id;
    }

    public ForumUser getUser() {
        return user;
    }

    public ForumThread getThread() {
        return thread;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
