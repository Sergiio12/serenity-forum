package com.serenity.forum.moderation;

import com.serenity.forum.audit.AuditableEntity;
import com.serenity.forum.user.ForumUser;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import org.hibernate.annotations.SQLRestriction;
import org.hibernate.envers.Audited;

/**
 * A private staff note about a member: shared knowledge for the team
 * (context of warnings, patterns of behaviour, agreements). Never visible
 * to the member or anyone outside the staff.
 */
@Audited
@Entity
@SQLRestriction("deleted = false")
@Table(name = "member_notes")
public class MemberNote extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** The member the note is about. */
    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    private ForumUser user;

    /** The staff author of the note. */
    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    private ForumUser author;

    @Column(nullable = false, length = 1000)
    private String note;

    public MemberNote() {
    }

    public MemberNote(ForumUser user, ForumUser author, String note) {
        this.user = user;
        this.author = author;
        this.note = note;
    }

    public Long getId() {
        return id;
    }

    public ForumUser getUser() {
        return user;
    }

    public ForumUser getAuthor() {
        return author;
    }

    public String getNote() {
        return note;
    }

}
