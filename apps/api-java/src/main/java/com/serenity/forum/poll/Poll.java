package com.serenity.forum.poll;

import com.serenity.forum.audit.AuditableEntity;
import com.serenity.forum.thread.ForumThread;
import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OneToOne;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import org.hibernate.envers.Audited;
import org.hibernate.envers.NotAudited;

import java.util.ArrayList;
import java.util.List;

/**
 * A poll attached to a thread: one question with ordered options. A thread can
 * hold at most one poll.
 */
@Audited
@Entity
@Table(name = "polls")
public class Poll extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "thread_id", nullable = false, unique = true)
    private ForumThread thread;

    @Column(nullable = false, length = 200)
    private String question;

    @Column(nullable = false)
    private boolean closed = false;

    @NotAudited
    @OneToMany(mappedBy = "poll", cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.EAGER)
    @OrderBy("position asc")
    private List<PollOption> options = new ArrayList<>();

    public Long getId() {
        return id;
    }

    public ForumThread getThread() {
        return thread;
    }

    public void setThread(ForumThread thread) {
        this.thread = thread;
    }

    public String getQuestion() {
        return question;
    }

    public void setQuestion(String question) {
        this.question = question;
    }

    public boolean isClosed() {
        return closed;
    }

    public void setClosed(boolean closed) {
        this.closed = closed;
    }

    public List<PollOption> getOptions() {
        return options;
    }

    /**
     * Replaces the options of the poll, keeping their positions in sync.
     */
    public void replaceOptions(List<String> labels) {
        options.clear();
        for (int index = 0; index < labels.size(); index++) {
            PollOption option = new PollOption();
            option.setPoll(this);
            option.setLabel(labels.get(index));
            option.setPosition(index);
            options.add(option);
        }
    }
}
