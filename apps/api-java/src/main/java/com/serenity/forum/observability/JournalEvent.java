package com.serenity.forum.observability;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

/**
 * One entry of the unified event journal: everything worth remembering about
 * the behaviour of the application under the same envelope — when it happened,
 * how severe it was, which channel raised it, who acted (or their address when
 * nobody is authenticated), which request chain it belongs to and a machine
 * action with free detail for the administration to reconstruct the story.
 */
@Entity
@Table(name = "event_journal")
public class JournalEvent {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "created_at", nullable = false)
    private Instant createdAt;

    /** Severity: INFO, WARN or ERROR. */
    @Column(nullable = false, length = 10)
    private String level;

    /** Origin lane: audit, security, moderation, system… */
    @Column(nullable = false, length = 24)
    private String channel;

    /** Name behind the action; null when the system or a guest wrote it. */
    @Column(length = 120)
    private String actor;

    /** Client address when the event came from a request. */
    @Column(length = 45)
    private String ip;

    /** Request chain this event belongs to (response header X-Request-Id). */
    @Column(name = "correlation_id", length = 36)
    private String correlationId;

    /** Machine-readable action slug, e.g. request_unauthenticated. */
    @Column(nullable = false, length = 60)
    private String action;

    /** Human detail or trimmed stack trace. */
    @Column(length = 4000)
    private String detail;

    public JournalEvent() {
        // JPA requires the no-arg constructor.
    }

    /** Applies the write envelope to this row. */
    public void apply(JournalDtos.JournalEnvelope envelope) {
        this.createdAt = envelope.at() == null ? Instant.now() : envelope.at();
        this.level = envelope.level();
        this.channel = envelope.channel();
        this.actor = envelope.actor();
        this.ip = envelope.ip();
        this.correlationId = envelope.correlationId();
        this.action = envelope.action();
        this.detail = envelope.detail();
    }

    public Long getId() {
        return id;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public String getLevel() {
        return level;
    }

    public String getChannel() {
        return channel;
    }

    public String getActor() {
        return actor;
    }

    public String getIp() {
        return ip;
    }

    public String getCorrelationId() {
        return correlationId;
    }

    public String getAction() {
        return action;
    }

    public String getDetail() {
        return detail;
    }
}
