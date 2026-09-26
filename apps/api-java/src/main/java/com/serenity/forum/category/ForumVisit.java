package com.serenity.forum.category;

import com.serenity.forum.audit.AuditableEntity;
import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

/**
 * Last time a member opened a forum node: everything posted after it keeps
 * the node marked as unread, exactly like XenForo's read markers.
 */
@Entity
@Table(name = "forum_visits", uniqueConstraints = @UniqueConstraint(columnNames = { "user_id", "category_slug" }))
public class ForumVisit extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Column(name = "category_slug", nullable = false, length = 60)
    private String categorySlug;

    @Column(name = "visited_at", nullable = false)
    private Instant visitedAt;

    public ForumVisit() {
    }

    public ForumVisit(Long userId, String categorySlug, Instant visitedAt) {
        this.userId = userId;
        this.categorySlug = categorySlug;
        this.visitedAt = visitedAt;
    }

    public Long getId() {
        return id;
    }

    public Long getUserId() {
        return userId;
    }

    public String getCategorySlug() {
        return categorySlug;
    }

    public Instant getVisitedAt() {
        return visitedAt;
    }

    public void setVisitedAt(Instant visitedAt) {
        this.visitedAt = visitedAt;
    }
}
