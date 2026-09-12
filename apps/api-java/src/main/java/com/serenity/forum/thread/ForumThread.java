package com.serenity.forum.thread;

import com.serenity.forum.forum.Category;
import com.serenity.forum.prefix.ThreadPrefix;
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

import java.time.Instant;

/**
 * A conversation thread inside a board. Named {@code ForumThread} to avoid clashing with
 * {@link java.lang.Thread}.
 */
@Entity
@Table(name = "forum_threads")
public class ForumThread {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "category_id")
    private Category category;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "author_id")
    private ForumUser author;

    @Column(nullable = false, length = 150)
    private String title;

    @Column(nullable = false)
    private boolean sticky = false;

    @Column(nullable = false)
    private boolean locked = false;

    @Column(nullable = false)
    private long viewCount = 0;

    @Column(nullable = false)
    private long replyCount = 0;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    @Column(nullable = false)
    private Instant lastPostAt = Instant.now();

    @Column(nullable = false)
    private boolean deleted = false;

    @Column(name = "best_answer_post_id")
    private Long bestAnswerPostId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "prefix_id")
    private ThreadPrefix prefix;

    public Long getId() {
        return id;
    }

    public Long getBestAnswerPostId() {
        return bestAnswerPostId;
    }

    public void setBestAnswerPostId(Long bestAnswerPostId) {
        this.bestAnswerPostId = bestAnswerPostId;
    }

    public ThreadPrefix getPrefix() {
        return prefix;
    }

    public void setPrefix(ThreadPrefix prefix) {
        this.prefix = prefix;
    }

    public Category getCategory() {
        return category;
    }

    public void setCategory(Category category) {
        this.category = category;
    }

    public ForumUser getAuthor() {
        return author;
    }

    public void setAuthor(ForumUser author) {
        this.author = author;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = title;
    }

    public boolean isSticky() {
        return sticky;
    }

    public void setSticky(boolean sticky) {
        this.sticky = sticky;
    }

    public boolean isLocked() {
        return locked;
    }

    public void setLocked(boolean locked) {
        this.locked = locked;
    }

    public long getViewCount() {
        return viewCount;
    }

    public void setViewCount(long viewCount) {
        this.viewCount = viewCount;
    }

    public long getReplyCount() {
        return replyCount;
    }

    public void setReplyCount(long replyCount) {
        this.replyCount = replyCount;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void setCreatedAt(Instant createdAt) {
        this.createdAt = createdAt;
    }

    public Instant getLastPostAt() {
        return lastPostAt;
    }

    public void setLastPostAt(Instant lastPostAt) {
        this.lastPostAt = lastPostAt;
    }

    public boolean isDeleted() {
        return deleted;
    }

    public void setDeleted(boolean deleted) {
        this.deleted = deleted;
    }
}
