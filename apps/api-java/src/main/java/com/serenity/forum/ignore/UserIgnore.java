package com.serenity.forum.ignore;

import com.serenity.forum.audit.AuditableEntity;
import com.serenity.forum.user.ForumUser;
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
 * The relationship "one member ignores another": their messages collapse in
 * threads for the ignorer.
 */
@Entity
@Table(name = "user_ignores", uniqueConstraints = @UniqueConstraint(name = "uq_user_ignores",
        columnNames = {"ignorer_id", "ignored_id"}))
public class UserIgnore extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "ignorer_id")
    private ForumUser ignorer;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "ignored_id")
    private ForumUser ignored;

    public ForumUser getIgnorer() {
        return ignorer;
    }

    public void setIgnorer(ForumUser ignorer) {
        this.ignorer = ignorer;
    }

    public ForumUser getIgnored() {
        return ignored;
    }

    public void setIgnored(ForumUser ignored) {
        this.ignored = ignored;
    }
}
