package com.serenity.forum.conversation;

import com.serenity.forum.audit.AuditableEntity;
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
 * Membership of one member inside a conversation. {@code lastReadAt} drives the
 * unread counter of the inbox and {@code leftAt} removes the member from the
 * active recipients while keeping the history readable.
 */
@Entity
@Table(name = "conversation_participants")
public class ConversationParticipant extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "conversation_id", nullable = false)
    private Conversation conversation;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private ForumUser user;

    @Column(nullable = false)
    private Instant joinedAt = Instant.now();

    @Column
    private Instant lastReadAt;

    @Column
    private Instant leftAt;

    public ConversationParticipant() {
        // JPA constructor.
    }

    public ConversationParticipant(Conversation conversation, ForumUser user, Instant joinedAt) {
        this.conversation = conversation;
        this.user = user;
        this.joinedAt = joinedAt;
    }

    public Conversation getConversation() {
        return conversation;
    }

    public ForumUser getUser() {
        return user;
    }

    public Instant getLastReadAt() {
        return lastReadAt;
    }

    public void setLastReadAt(Instant lastReadAt) {
        this.lastReadAt = lastReadAt;
    }

    public Instant getLeftAt() {
        return leftAt;
    }

    public void leave(Instant at) {
        this.leftAt = at;
    }
}
