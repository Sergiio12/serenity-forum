package com.serenity.forum.safety;

import com.serenity.forum.audit.AuditableEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.SQLRestriction;

/**
 * One entry of the safety lexicon. Stored normalised (lowercase, no accents)
 * and matched as a whole word or as a phrase, never as a regular expression.
 *
 * <p>Not Envers-audited on purpose: the ruleset changes are written to the
 * moderation log with their author, which is the trail the staff reads, and
 * the table itself keeps soft-deleted rows.</p>
 */
@Entity
@SQLRestriction("deleted = false")
@Table(name = "safety_terms")
public class SafetyTerm extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 120, unique = true)
    private String pattern;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private SafetySeverity severity = SafetySeverity.MEDIUM;

    @Column(nullable = false)
    private boolean enabled = true;

    public SafetyTerm() {
        // Required by JPA.
    }

    public SafetyTerm(String pattern, SafetySeverity severity) {
        this.pattern = pattern;
        this.severity = severity;
    }

    public Long getId() {
        return id;
    }

    public String getPattern() {
        return pattern;
    }

    public SafetySeverity getSeverity() {
        return severity;
    }

    public void setSeverity(SafetySeverity severity) {
        this.severity = severity;
    }

    public boolean isEnabled() {
        return enabled;
    }

    public void setEnabled(boolean enabled) {
        this.enabled = enabled;
    }
}
