package com.serenity.forum.mood;

import java.time.LocalDate;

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
import jakarta.persistence.UniqueConstraint;
import org.hibernate.envers.Audited;
import org.hibernate.envers.NotAudited;

/**
 * One day of the member's private mood journal: how the day felt (1-5) and
 * an optional note. Entries are only visible to their author.
 */
@Audited
@Entity
@Table(name = "mood_entries", uniqueConstraints = @UniqueConstraint(columnNames = { "user_id", "entry_date" }))
public class MoodEntry extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    private ForumUser user;

    @Column(name = "entry_date", nullable = false)
    private LocalDate entryDate;

    /**
     * How the day felt, from 1 (very low) to 5 (great). Neither the mood nor
     * the note is audited (S-98): a journal rewrite must not leave the earlier
     * words in {@code mood_entries_aud}, a table nobody reads. The revision
     * keeps who and when, like the member row (ADR 0034).
     */
    @NotAudited
    @Column(nullable = false)
    private int mood;

    @NotAudited
    @Column(length = 500)
    private String note;

    public MoodEntry() {
    }

    public MoodEntry(ForumUser user, LocalDate entryDate, int mood, String note) {
        this.user = user;
        this.entryDate = entryDate;
        this.mood = mood;
        this.note = note;
    }

    public Long getId() {
        return id;
    }

    public ForumUser getUser() {
        return user;
    }

    public LocalDate getEntryDate() {
        return entryDate;
    }

    public int getMood() {
        return mood;
    }

    public String getNote() {
        return note;
    }

    public void setMood(int mood) {
        this.mood = mood;
    }

    public void setNote(String note) {
        this.note = note;
    }
}
