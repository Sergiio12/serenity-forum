package com.serenity.forum.notification;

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

import java.time.Instant;

/**
 * One unread/read event delivered to a member's notification bell.
 */
@Audited
@Entity
@SQLRestriction("deleted = false")
@Table(name = "notifications")
public class Notification extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "recipient_id", nullable = false)
    private ForumUser recipient;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "actor_id")
    private ForumUser actor;

    @Column(nullable = false, length = 30)
    @Enumerated(EnumType.STRING)
    private NotificationType type;

    @Column
    private Long threadId;

    /** Message the event happened on, when there is one; the bell opens its page. */
    @Column
    private Long postId;

    @Column(length = 150)
    private String threadTitle;

    /** The wall where a social event occurred; old rows need not have one. */
    @Column(length = 20)
    private String targetProfileUsername;

    /** The Spanish rendering; what every reader saw before templates existed. */
    @Column(nullable = false, length = 300)
    private String message;

    /** The Spanish template (dictionary key) the text is rendered from, when known. */
    @Column(length = 300)
    private String template;

    /** The template arguments as a JSON array; see {@link Notice#argsJson}. */
    @Column(length = 600)
    private String args;

    @NotAudited
    @Column
    private Instant readAt;

    public Long getId() {
        return id;
    }

    public ForumUser getRecipient() {
        return recipient;
    }

    public void setRecipient(ForumUser recipient) {
        this.recipient = recipient;
    }

    public ForumUser getActor() {
        return actor;
    }

    public void setActor(ForumUser actor) {
        this.actor = actor;
    }

    public NotificationType getType() {
        return type;
    }

    public void setType(NotificationType type) {
        this.type = type;
    }

    public Long getThreadId() {
        return threadId;
    }

    public void setThreadId(Long threadId) {
        this.threadId = threadId;
    }

    public Long getPostId() {
        return postId;
    }

    public void setPostId(Long postId) {
        this.postId = postId;
    }

    public String getThreadTitle() {
        return threadTitle;
    }

    public void setThreadTitle(String threadTitle) {
        this.threadTitle = threadTitle;
    }

    public String getTargetProfileUsername() {
        return targetProfileUsername;
    }

    public void setTargetProfileUsername(String targetProfileUsername) {
        this.targetProfileUsername = targetProfileUsername;
    }

    public String getMessage() {
        return message;
    }

    public void setMessage(String message) {
        this.message = message;
    }

    public String getTemplate() {
        return template;
    }

    public void setTemplate(String template) {
        this.template = template;
    }

    public String getArgs() {
        return args;
    }

    public void setArgs(String args) {
        this.args = args;
    }

    public Instant getReadAt() {
        return readAt;
    }

    public void setReadAt(Instant readAt) {
        this.readAt = readAt;
    }

}
