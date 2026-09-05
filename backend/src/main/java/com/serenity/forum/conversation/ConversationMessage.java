package com.serenity.forum.conversation;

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
 * One message written by a participant inside a conversation.
 */
@Entity
@Table(name = "conversation_messages")
public class ConversationMessage {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "conversation_id", nullable = false)
    private Conversation conversation;

    @ManyToOne(fetch = FetchType.EAGER, optional = false)
    @JoinColumn(name = "author_id", nullable = false)
    private ForumUser author;

    @Column(nullable = false, length = 5000)
    private String body;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    public ConversationMessage() {
        // JPA constructor.
    }

    public ConversationMessage(Conversation conversation, ForumUser author, String body, Instant createdAt) {
        this.conversation = conversation;
        this.author = author;
        this.body = body;
        this.createdAt = createdAt;
    }

    public Conversation getConversation() {
        return conversation;
    }

    public Long getId() {
        return id;
    }

    public ForumUser getAuthor() {
        return author;
    }

    public String getBody() {
        return body;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
