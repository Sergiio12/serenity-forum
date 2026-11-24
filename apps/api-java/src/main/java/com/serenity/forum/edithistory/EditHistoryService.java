package com.serenity.forum.edithistory;

import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.i18n.MessageKey;
import com.serenity.forum.post.Post;
import com.serenity.forum.post.PostRepository;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserMapper;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;

/**
 * Edit history use cases: snapshotting content before every edit, listing
 * the revisions of a message and restoring one of them.
 */
@Service
public class EditHistoryService {

    private final PostEditHistoryRepository revisions;
    private final PostRepository posts;
    private final UserMapper userMapper;

    public EditHistoryService(PostEditHistoryRepository revisions, PostRepository posts, UserMapper userMapper) {
        this.revisions = revisions;
        this.posts = posts;
        this.userMapper = userMapper;
    }

    /**
     * Snapshots how the message reads right now and bumps its edit counter.
     * Callers must have already authorized the edit itself.
     */
    @Transactional
    public void recordPreviousContent(Post post, ForumUser editor, String reason) {
        PostEditHistory revision = new PostEditHistory();
        revision.setPost(post);
        revision.setEditor(editor);
        revision.setPreviousContent(post.getContent());
        revision.setEditReason(blankToNull(reason));
        revisions.save(revision);
        post.setEditReason(blankToNull(reason));
        post.setEditCount(post.getEditCount() + 1);
    }

    /**
     * Every revision of a message, newest first. Reading what a message said
     * before being edited is reserved to its author and to the staff; a message
     * that does not exist simply has no revisions.
     */
    @Transactional(readOnly = true)
    public List<EditHistoryDto> revisionsOf(Long postId, ForumUser viewer) {
        Optional<Post> post = posts.findById(postId);
        if (post.isEmpty()) {
            return List.of();
        }
        requireAuthorOrStaff(post.get(), viewer, MessageKey.of("consultar el historial de ediciones"));
        return revisions.findByPostIdOrderByEditedAtDesc(postId).stream()
                .map(this::toDto)
                .toList();
    }

    /** The public edit reason a restoration prints under the message. */
    public static final String RESTORE_REASON = "Restauración de una edición anterior";

    /**
     * The text of one revision, for the author or the staff to put back. The
     * restoration itself is an edit like any other and goes through the edit
     * pipeline (S-115): a silenced member cannot restore, the restored text
     * meets the word filters, the quarantine and the safety lexicon again,
     * and a text the team edited away does not come back behind their backs.
     */
    @Transactional(readOnly = true)
    public String revisionContent(Long postId, Long revisionId, ForumUser restorer) {
        Post post = posts.findWithRelationsById(postId)
                .orElseThrow(() -> new NotFoundException("Mensaje", postId));
        requireAuthorOrStaff(post, restorer, MessageKey.of("restaurar ediciones"));
        return revisions.findById(revisionId)
                .filter(candidate -> postId.equals(candidate.getPostId()))
                .orElseThrow(() -> new NotFoundException("Revisión", revisionId))
                .getPreviousContent();
    }

    /**
     * Only the author of the message or the staff may read its revisions or
     * restore one of them.
     */
    private void requireAuthorOrStaff(Post post, ForumUser user, MessageKey action) {
        boolean author = post.getAuthor().getId().equals(user.getId());
        if (!author && !user.isStaff()) {
            throw new ForbiddenException("Solo el autor del mensaje o el equipo pueden {0}.", action);
        }
    }

    private String blankToNull(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        return value.trim();
    }

    private EditHistoryDto toDto(PostEditHistory revision) {
        return new EditHistoryDto(revision.getId(), userMapper.toCard(revision.getEditor()),
                revision.getEditedAt(), revision.getPreviousContent(), revision.getEditReason());
    }
}
