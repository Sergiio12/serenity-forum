package com.serenity.forum.profilepost;

import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.common.WriteAccess;
import com.serenity.forum.access.AuditService;
import com.serenity.forum.audit.AuditActors;
import com.serenity.forum.moderation.ModerationService;
import com.serenity.forum.moderation.ModAction;
import com.serenity.forum.moderation.IsolationService;
import com.serenity.forum.mention.MentionService;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.MemberCardDto;
import com.serenity.forum.user.UserService;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

/**
 * Profile wall: members write short public posts on each other's profile,
 * like them and staff can remove rule-breaking ones (audited).
 */
@Service
public class ProfilePostService {

    private static final int EXCERPT_LENGTH = 120;

    /** Usernames shown in the "… likes this." strip before collapsing to a count. */
    private static final int LIKER_NAMES_SHOWN = 5;

    private final WallStores stores;
    private final UserService userService;
    private final NotificationService notificationService;
    private final ModerationService moderationService;
    private final IsolationService isolationService;
    private final MentionService mentionService;
    private final com.serenity.forum.user.SettingsService settingsService;
    private final AuditService audit;

    @java.lang.SuppressWarnings("checkstyle:ParameterNumber")
    public ProfilePostService(WallStores stores, UserService userService, NotificationService notificationService,
            ModerationService moderationService, IsolationService isolationService, MentionService mentionService,
            com.serenity.forum.user.SettingsService settingsService, AuditService audit) {
        this.stores = stores;
        this.userService = userService;
        this.notificationService = notificationService;
        this.moderationService = moderationService;
        this.isolationService = isolationService;
        this.mentionService = mentionService;
        this.settingsService = settingsService;
        this.audit = audit;
    }

    /**
     * Lists the wall of a member, newest first. Public for everyone.
     */
    @Transactional(readOnly = true)
    public PageResponse<ProfilePostDto> list(String ownerUsername, String viewerUsername, int page, int size) {
        userService.requireUser(ownerUsername);
        Page<ProfilePostDto> rows = stores.posts()
                .findByOwnerUsernameOrderByCreatedAtDescIdDesc(ownerUsername, PageRequest.of(page, size))
                .map(post -> toDto(post, viewer(viewerUsername)));
        return new PageResponse<>(rows.getContent(), rows.getNumber(), rows.getSize(),
                rows.getTotalElements(), rows.getTotalPages());
    }

    /**
     * Writes on a member's wall. Suspended or silenced members cannot write and
     * the owner gets a notification unless the post is their own.
     */
    @Transactional
    public ProfilePostDto write(String ownerUsername, String authorUsername, CreateProfilePostRequest request) {
        ForumUser owner = userService.requireUser(ownerUsername);
        ForumUser author = userService.requireUser(authorUsername);
        WriteAccess.requireWritable(author);
        if (!owner.getId().equals(author.getId()) && isolationService.blocks(author, owner)) {
            throw new ForbiddenException("Estás aislado: no puedes escribir en el perfil de "
                    + owner.getUsername() + ".");
        }
        if (!settingsService.acceptsWallPosts(owner, author)) {
            throw new ForbiddenException(owner.getUsername() + " no acepta publicaciones en su muro.");
        }
        ProfilePost post = stores.posts().save(new ProfilePost(owner, author, request.body().trim(), Instant.now()));
        notificationService.notify(owner, author, NotificationType.PROFILE_POST, null, null,
                author.getUsername() + " ha escrito en tu perfil: " + excerpt(post.getBody()));
        mentionService.notifyMentions(post.getBody(), author, null, null);
        return toDto(post, author);
    }

    /**
     * Toggles the like of the logged-in member on a profile post.
     */
    @Transactional
    public ProfilePostDto toggleLike(long postId, String username) {
        ProfilePost post = requirePost(postId);
        ForumUser user = userService.requireUser(username);
        var existing = stores.likes().findByPostIdAndUserId(postId, user.getId());
        if (existing.isPresent()) {
            stores.likes().delete(existing.get());
            post.setLikeCount(Math.max(0, post.getLikeCount() - 1));
        } else {
            stores.likes().save(new ProfilePostLike(post, user, Instant.now()));
            post.setLikeCount(post.getLikeCount() + 1);
            notificationService.notify(post.getOwner(), user, NotificationType.LIKE, null, null,
                    "A " + user.getUsername() + " le gusta tu publicación en el perfil.");
        }
        stores.posts().save(post);
        return toDto(post, user);
    }

    /**
     * Comments on a wall post. Suspended, silenced or isolated members cannot
     * comment and the post author is notified (unless the commenter is the
     * author).
     */
    @Transactional
    public ProfilePostDto comment(long postId, String commenterUsername, CreateProfileCommentRequest request) {
        ProfilePost post = requirePost(postId);
        ForumUser commenter = userService.requireUser(commenterUsername);
        WriteAccess.requireWritable(commenter);
        ForumUser postAuthor = post.getAuthor();
        if (!postAuthor.getId().equals(commenter.getId())
                && isolationService.blocks(commenter, postAuthor)) {
            throw new ForbiddenException("No puedes comentar en esta publicación.");
        }
        ProfilePostComment saved = stores.comments()
                .save(new ProfilePostComment(post, commenter, request.body().trim(), Instant.now()));
        if (!postAuthor.getId().equals(commenter.getId())) {
            notificationService.notify(postAuthor, commenter, NotificationType.PROFILE_REPLY, null, null,
                    commenter.getUsername() + " ha comentado tu publicación: " + excerpt(saved.getBody()));
        }
        mentionService.notifyMentions(saved.getBody(), commenter, null, null);
        return toDto(post, commenter);
    }

    /**
     * Toggles the like of the logged-in member on a wall post comment.
     */
    @Transactional
    public ProfilePostCommentDto toggleCommentLike(long commentId, String username) {
        ProfilePostComment comment = stores.comments().findById(commentId)
                .orElseThrow(() -> new NotFoundException("Comentario", commentId));
        ForumUser user = userService.requireUser(username);
        var existing = stores.commentLikes().findByCommentIdAndUserId(commentId, user.getId());
        if (existing.isPresent()) {
            stores.commentLikes().delete(existing.get());
            comment.setLikeCount(Math.max(0, comment.getLikeCount() - 1));
        } else {
            stores.commentLikes().save(new ProfilePostCommentLike(comment, user, Instant.now()));
            comment.setLikeCount(comment.getLikeCount() + 1);
            if (!comment.getAuthor().getId().equals(user.getId())) {
                notificationService.notify(comment.getAuthor(), user, NotificationType.LIKE, null, null,
                        "A " + user.getUsername() + " le gusta tu comentario.");
            }
        }
        stores.comments().save(comment);
        return toCommentDto(comment, user);
    }

    /**
     * Edits a profile post: its author or a staff member. Staff edits are
     * audited in the moderation log.
     */
    @Transactional
    public ProfilePostDto edit(long postId, String requesterUsername, UpdateProfilePostRequest request) {
        ProfilePost post = requirePost(postId);
        ForumUser requester = userService.requireUser(requesterUsername);
        boolean isAuthor = post.getAuthor().getId().equals(requester.getId());
        if (!isAuthor && !requester.isStaff()) {
            throw new ForbiddenException("Solo el autor o el equipo pueden editar esta publicación.");
        }
        post.setBody(request.body().trim());
        stores.posts().save(post);
        if (!isAuthor) {
            moderationService.log(requesterUsername, ModAction.EDIT_PROFILE_POST, "MURO",
                    post.getOwner().getUsername(),
                    "Publicación de " + post.getAuthor().getUsername() + " editada por el equipo");
        }
        return toDto(post, requester);
    }

    /**
     * Removes a profile post: its author or a staff member. Staff deletions
     * are audited in the moderation log.
     */
    @Transactional
    public void delete(long postId, String requesterUsername) {
        ProfilePost post = requirePost(postId);
        ForumUser requester = userService.requireUser(requesterUsername);
        boolean isAuthor = post.getAuthor().getId().equals(requester.getId());
        if (!isAuthor && !requester.isStaff()) {
            throw new ForbiddenException("Solo el autor o el equipo pueden eliminar esta publicación.");
        }
        // Content is flagged, not removed: the post and its comments hide at one
        // shared instant, and the reports that pointed here render as deleted
        // content instead of disappearing from the queue. The likes do go away —
        // they are preferences, not content (ADR 0006)— and leaving them would
        // keep rows whose eagerly loaded comment is hidden.
        Instant moment = Instant.now();
        Long actor = AuditActors.currentOrNull();
        post.markDeleted(actor, moment);
        for (ProfilePostComment comment : stores.comments().findByPostIdOrderByCreatedAtAscIdAsc(postId)) {
            stores.commentLikes().deleteByCommentId(comment.getId());
            comment.markDeleted(actor, moment);
        }
        stores.likes().deleteByPostId(postId);
        if (!isAuthor) {
            moderationService.log(requesterUsername, ModAction.DELETE_PROFILE_POST, "MURO",
                    post.getOwner().getUsername(), "Publicación de " + post.getAuthor().getUsername());
        }
        audit.record(requesterUsername, "record_deleted", "Publicación de muro " + postId + " borrada");
    }

    private ForumUser viewer(String viewerUsername) {
        return viewerUsername == null ? null : userService.requireUser(viewerUsername);
    }

    private ProfilePost requirePost(long postId) {
        return stores.posts().findById(postId)
                .orElseThrow(() -> new NotFoundException("Publicación", postId));
    }

    private ProfilePostDto toDto(ProfilePost post, ForumUser viewer) {
        boolean likedByMe = viewer != null
                && stores.likes().findByPostIdAndUserId(post.getId(), viewer.getId()).isPresent();
        MemberCardDto author = userService.toCard(post.getAuthor());
        List<ProfilePostCommentDto> comments = stores.comments()
                .findByPostIdOrderByCreatedAtAscIdAsc(post.getId()).stream()
                .map(comment -> toCommentDto(comment, viewer))
                .toList();
        return new ProfilePostDto(post.getId(), post.getPublicKey(), author, post.getBody(),
                post.getLikeCount(), likedByMe,
                likerUsernames(post.getId()), comments, post.getCreatedAt());
    }

    /** Usernames that liked a post, oldest first, capped for the summary strip. */
    private List<String> likerUsernames(long postId) {
        return stores.likes().findLikerUsernames(postId).stream()
                .limit(LIKER_NAMES_SHOWN)
                .toList();
    }

    private ProfilePostCommentDto toCommentDto(ProfilePostComment comment, ForumUser viewer) {
        boolean likedByMe = viewer != null
                && stores.commentLikes().findByCommentIdAndUserId(comment.getId(), viewer.getId()).isPresent();
        return new ProfilePostCommentDto(comment.getId(), comment.getPublicKey(),
                userService.toCard(comment.getAuthor()),
                comment.getBody(), comment.getLikeCount(), likedByMe,
                stores.commentLikes().findLikerUsernames(comment.getId()).stream()
                        .limit(LIKER_NAMES_SHOWN)
                        .toList(),
                comment.getCreatedAt());
    }

    private String excerpt(String text) {
        String singleLine = text.replaceAll("\\s+", " ").trim();
        return singleLine.length() <= EXCERPT_LENGTH ? singleLine : singleLine.substring(0, EXCERPT_LENGTH) + "…";
    }
}
