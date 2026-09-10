package com.serenity.forum.observability;

import java.time.Instant;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/**
 * One detected anomaly of the platform: an unexpected error, a security
 * rejection or a notable warning. Persisted so the administration can
 * detect, review and close incidents after the fact.
 */
@Entity
@Table(name = "system_logs")
public class SystemLog {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Severity: INFO, WARN or ERROR. */
    @Column(nullable = false, length = 10)
    private String level;

    /** Origin area: api, security, database, moderation or system. */
    @Column(nullable = false, length = 40)
    private String source;

    @Column(nullable = false, length = 500)
    private String message;

    /** Stack trace or extra context, trimmed. */
    @Column(length = 4000)
    private String detail;

    /** Member related to the incident, when known. */
    @Column(length = 20)
    private String username;

    @Column(length = 300)
    private String path;

    @Column(name = "http_method", length = 10)
    private String httpMethod;

    @Column(name = "http_status")
    private Integer httpStatus;

    /** Reviewed by the administration. */
    @Column(nullable = false)
    private boolean resolved = false;

    @Column(name = "resolved_by", length = 20)
    private String resolvedBy;

    @Column(nullable = false)
    private Instant createdAt = Instant.now();

    public SystemLog() {
    }

    public void apply(SystemLogDtos.SystemLogEvent event) {
        this.level = event.level();
        this.source = event.source();
        this.message = event.message();
        this.detail = event.detail();
        this.username = event.username();
        this.path = event.path();
        this.httpMethod = event.httpMethod();
        this.httpStatus = event.httpStatus();
    }

    public Long getId() {
        return id;
    }

    public String getLevel() {
        return level;
    }

    public String getSource() {
        return source;
    }

    public String getMessage() {
        return message;
    }

    public String getDetail() {
        return detail;
    }

    public String getUsername() {
        return username;
    }

    public String getPath() {
        return path;
    }

    public String getHttpMethod() {
        return httpMethod;
    }

    public Integer getHttpStatus() {
        return httpStatus;
    }

    public boolean isResolved() {
        return resolved;
    }

    public String getResolvedBy() {
        return resolvedBy;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }

    public void markResolved(String by) {
        this.resolved = true;
        this.resolvedBy = by;
    }

    public void reopen() {
        this.resolved = false;
        this.resolvedBy = null;
    }
}
