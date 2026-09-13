package com.serenity.forum.automod;

import java.time.Instant;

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

/**
 * One automoderation rule. The pattern is stored lowercased and is matched as
 * a whole word, never as a regular expression: an administrator types it and
 * it must not be able to change meaning or hang a request.
 */
@Entity
@Table(name = "word_filters")
public class WordFilter {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 80, unique = true)
    private String pattern;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private WordFilterAction action = WordFilterAction.QUARANTINE;

    @Column(nullable = false)
    private boolean enabled = true;

    @Column(nullable = false)
    private long hits;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by")
    private ForumUser createdBy;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    public WordFilter() {
        // Required by JPA.
    }

    public WordFilter(String pattern, WordFilterAction action, ForumUser createdBy) {
        this.pattern = pattern;
        this.action = action;
        this.createdBy = createdBy;
    }

    public Long getId() {
        return id;
    }

    public String getPattern() {
        return pattern;
    }

    public void setPattern(String pattern) {
        this.pattern = pattern;
    }

    public WordFilterAction getAction() {
        return action;
    }

    public void setAction(WordFilterAction action) {
        this.action = action;
    }

    public boolean isEnabled() {
        return enabled;
    }

    public void setEnabled(boolean enabled) {
        this.enabled = enabled;
    }

    public long getHits() {
        return hits;
    }

    /** Counts one more message caught by this filter. */
    public void registerHit() {
        this.hits++;
    }

    public ForumUser getCreatedBy() {
        return createdBy;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
