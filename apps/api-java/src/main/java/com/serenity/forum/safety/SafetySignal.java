package com.serenity.forum.safety;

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
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;

import java.time.Instant;
import java.util.UUID;

/**
 * A possible situation of risk, waiting for a person of the team to look.
 *
 * <p>The row holds a reference to the content and the terms that matched,
 * never a copy of the text: the queue reads the live message, and when the
 * message is gone the signal shows as pointing at deleted content, as the
 * reports do. There is no Envers shadow of this table (ADR 0012).</p>
 */
@Entity
@Table(name = "safety_signals")
public class SafetySignal {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "public_key", nullable = false, updatable = false, length = 36)
    private String publicKey;

    /** The member the signal is about: the author of the content. */
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "user_id", nullable = false)
    private ForumUser user;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private SafetySignalSource source;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)
    private SafetySeverity severity;

    @Enumerated(EnumType.STRING)
    @Column(name = "content_type", nullable = false, length = 20)
    private SafetyContentType contentType;

    @Column(name = "post_id")
    private Long postId;

    @Column(name = "profile_post_id")
    private Long profilePostId;

    @Column(name = "profile_comment_id")
    private Long profileCommentId;

    @Column(name = "thread_id")
    private Long threadId;

    @Column(name = "matched_terms", length = 400)
    private String matchedTerms;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reporter_id")
    private ForumUser reporter;

    @Column(name = "reporter_note", length = 400)
    private String reporterNote;

    /** Who produced the verdict: the plain lexicon or the id of the risk classifier. */
    @Column(name = "assessed_by", length = 40)
    private String assessedBy;

    /** What the assessor wants the reviewer to know (a cue it saw, a severity it lowered). */
    @Column(name = "assessment_note", length = 200)
    private String assessmentNote;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private SafetySignalStatus status = SafetySignalStatus.OPEN;

    @Enumerated(EnumType.STRING)
    @Column(length = 20)
    private SafetyOutcome outcome;

    @Column(name = "review_note", length = 1000)
    private String reviewNote;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reviewed_by_id")
    private ForumUser reviewedBy;

    @Column(name = "reviewed_at")
    private Instant reviewedAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt = Instant.now();

    @PrePersist
    void stamp() {
        if (publicKey == null) {
            publicKey = UUID.randomUUID().toString();
        }
        if (createdAt == null) {
            createdAt = Instant.now();
        }
    }

    public Long getId() {
        return id;
    }

    public String getPublicKey() {
        return publicKey;
    }

    public ForumUser getUser() {
        return user;
    }

    public void setUser(ForumUser user) {
        this.user = user;
    }

    public SafetySignalSource getSource() {
        return source;
    }

    public void setSource(SafetySignalSource source) {
        this.source = source;
    }

    public SafetySeverity getSeverity() {
        return severity;
    }

    public void setSeverity(SafetySeverity severity) {
        this.severity = severity;
    }

    public SafetyContentType getContentType() {
        return contentType;
    }

    public void setContentType(SafetyContentType contentType) {
        this.contentType = contentType;
    }

    public Long getPostId() {
        return postId;
    }

    public void setPostId(Long postId) {
        this.postId = postId;
    }

    public Long getProfilePostId() {
        return profilePostId;
    }

    public void setProfilePostId(Long profilePostId) {
        this.profilePostId = profilePostId;
    }

    public Long getProfileCommentId() {
        return profileCommentId;
    }

    public void setProfileCommentId(Long profileCommentId) {
        this.profileCommentId = profileCommentId;
    }

    public Long getThreadId() {
        return threadId;
    }

    public void setThreadId(Long threadId) {
        this.threadId = threadId;
    }

    public String getMatchedTerms() {
        return matchedTerms;
    }

    public void setMatchedTerms(String matchedTerms) {
        this.matchedTerms = matchedTerms;
    }

    public ForumUser getReporter() {
        return reporter;
    }

    public void setReporter(ForumUser reporter) {
        this.reporter = reporter;
    }

    public String getReporterNote() {
        return reporterNote;
    }

    public void setReporterNote(String reporterNote) {
        this.reporterNote = reporterNote;
    }

    public String getAssessedBy() {
        return assessedBy;
    }

    public void setAssessedBy(String assessedBy) {
        this.assessedBy = assessedBy;
    }

    public String getAssessmentNote() {
        return assessmentNote;
    }

    public void setAssessmentNote(String assessmentNote) {
        this.assessmentNote = assessmentNote;
    }

    public SafetySignalStatus getStatus() {
        return status;
    }

    public void setStatus(SafetySignalStatus status) {
        this.status = status;
    }

    public SafetyOutcome getOutcome() {
        return outcome;
    }

    public void setOutcome(SafetyOutcome outcome) {
        this.outcome = outcome;
    }

    public String getReviewNote() {
        return reviewNote;
    }

    public void setReviewNote(String reviewNote) {
        this.reviewNote = reviewNote;
    }

    public ForumUser getReviewedBy() {
        return reviewedBy;
    }

    public void setReviewedBy(ForumUser reviewedBy) {
        this.reviewedBy = reviewedBy;
    }

    public Instant getReviewedAt() {
        return reviewedAt;
    }

    public void setReviewedAt(Instant reviewedAt) {
        this.reviewedAt = reviewedAt;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
