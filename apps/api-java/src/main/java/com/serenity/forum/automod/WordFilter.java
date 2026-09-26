package com.serenity.forum.automod;

import com.serenity.forum.audit.AuditableEntity;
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
import org.hibernate.annotations.SQLRestriction;
import org.hibernate.envers.Audited;
import org.hibernate.envers.NotAudited;

/**
 * One automoderation rule. The pattern is stored lowercased and is matched as
 * a whole word, never as a regular expression: an administrator types it and
 * it must not be able to change meaning or hang a request.
 */
@Audited
@Entity
@SQLRestriction("deleted = false")
@Table(name = "word_filters")
public class WordFilter extends AuditableEntity {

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

    @NotAudited
    @Column(nullable = false)
    private long hits;

    /**
     * Who created the rule, as a read-only view of the audit column
     * {@code created_by}: the trail writes the identifier and the member is loaded
     * from it, so there are not two sources for the same datum.
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by", insertable = false, updatable = false)
    private ForumUser author;

    public WordFilter() {
        // Required by JPA.
    }

    public WordFilter(String pattern, WordFilterAction action, ForumUser author) {
        this.pattern = pattern;
        this.action = action;
        // The column is written through the trail; the reference is kept so the
        // row just created answers with its author without a second read.
        this.author = author;
        setCreatedBy(author == null ? null : author.getId());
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

    public ForumUser getAuthor() {
        return author;
    }

}
