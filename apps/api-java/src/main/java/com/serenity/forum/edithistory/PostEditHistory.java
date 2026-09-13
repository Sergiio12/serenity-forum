package com.serenity.forum.edithistory;

import com.serenity.forum.audit.AuditableEntity;
import com.serenity.forum.post.Post;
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
 * A snapshot of how a message read before one of its edits. XenForo calls
 * this the edit history.
 */
@Entity
@Table(name = "post_edit_history")
public class PostEditHistory extends AuditableEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /**
     * Identifier of the revised message, readable on its own: checking that a
     * revision belongs to a message must not load the message, which the
     * visibility filter no longer returns once it is deleted.
     */
    @Column(name = "post_id", insertable = false, updatable = false)
    private Long postId;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "post_id")
    private Post post;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "editor_id")
    private ForumUser editor;

    @Column(name = "previous_content", nullable = false, length = 20000)
    private String previousContent;

    @Column(name = "edit_reason", length = 200)
    private String editReason;

    @Column(name = "edited_at", nullable = false)
    private Instant editedAt = Instant.now();

    public Long getId() {
        return id;
    }

    public Long getPostId() {
        return postId;
    }

    public Post getPost() {
        return post;
    }

    public void setPost(Post post) {
        this.post = post;
    }

    public ForumUser getEditor() {
        return editor;
    }

    public void setEditor(ForumUser editor) {
        this.editor = editor;
    }

    public String getPreviousContent() {
        return previousContent;
    }

    public void setPreviousContent(String previousContent) {
        this.previousContent = previousContent;
    }

    public String getEditReason() {
        return editReason;
    }

    public void setEditReason(String editReason) {
        this.editReason = editReason;
    }

    public Instant getEditedAt() {
        return editedAt;
    }

    public void setEditedAt(Instant editedAt) {
        this.editedAt = editedAt;
    }
}
