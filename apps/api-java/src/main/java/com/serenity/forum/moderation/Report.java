package com.serenity.forum.moderation;

import com.serenity.forum.audit.AuditableEntity;
import com.serenity.forum.post.Post;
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
import org.hibernate.envers.Audited;

import java.time.Instant;

/**
 * A member complaint about a message, reviewed by the moderation team.
 */
@Audited
@Entity
@Table(name = "reports")
public class Report extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "post_id")
    private Post post;

    /**
     * Identifier of the reported message, readable on its own.
     *
     * <p>A deleted message is not loaded any more —that is the point of the
     * visibility filter—, and the association above is a lazy proxy that fails
     * instead of returning nothing when the row it points at is hidden. The queue
     * reads the identifier and asks the repository, which answers «not found» the
     * way the filter intends, so a report outlives its content.</p>
     */
    @Column(name = "post_id", insertable = false, updatable = false)
    private Long postId;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "profile_post_id")
    private com.serenity.forum.profilepost.ProfilePost profilePost;

    /** Identifier of the reported wall post; same reason as {@link #postId}. */
    @Column(name = "profile_post_id", insertable = false, updatable = false)
    private Long profilePostId;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "reporter_id", nullable = false)
    private ForumUser reporter;

    @Column(nullable = false, length = 400)
    private String reason;

    @Column(nullable = false, length = 20)
    private String category = "RULE_BREAK";

    @Column(nullable = false, length = 12)
    @Enumerated(EnumType.STRING)
    private ReportStatus status = ReportStatus.OPEN;

    @Column(length = 400)
    private String resolutionNote;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "handled_by_id")
    private ForumUser handledBy;

    @Column
    private Instant handledAt;

    public Long getId() {
        return id;
    }

    public Long getPostId() {
        return postId;
    }

    public Long getProfilePostId() {
        return profilePostId;
    }

    public Post getPost() {
        return post;
    }

    public com.serenity.forum.profilepost.ProfilePost getProfilePost() {
        return profilePost;
    }

    /**
     * Keeps the read-only identifier in step with the association: it is
     * filled from the column on load, not on save, so a report rendered right
     * after being filed used to come back as «content deleted».
     */
    public void setProfilePost(com.serenity.forum.profilepost.ProfilePost profilePost) {
        this.profilePost = profilePost;
        this.profilePostId = profilePost == null ? null : profilePost.getId();
    }

    /** Same rule as {@link #setProfilePost}. */
    public void setPost(Post post) {
        this.post = post;
        this.postId = post == null ? null : post.getId();
    }

    public ForumUser getReporter() {
        return reporter;
    }

    public void setReporter(ForumUser reporter) {
        this.reporter = reporter;
    }

    public String getReason() {
        return reason;
    }

    public String getCategory() {
        return category;
    }

    public void setCategory(String category) {
        this.category = category;
    }

    public void setReason(String reason) {
        this.reason = reason;
    }

    public ReportStatus getStatus() {
        return status;
    }

    public void setStatus(ReportStatus status) {
        this.status = status;
    }

    public String getResolutionNote() {
        return resolutionNote;
    }

    public void setResolutionNote(String resolutionNote) {
        this.resolutionNote = resolutionNote;
    }

    public ForumUser getHandledBy() {
        return handledBy;
    }

    public void setHandledBy(ForumUser handledBy) {
        this.handledBy = handledBy;
    }

    public Instant getHandledAt() {
        return handledAt;
    }

    public void setHandledAt(Instant handledAt) {
        this.handledAt = handledAt;
    }
}
