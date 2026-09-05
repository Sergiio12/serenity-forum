package com.serenity.forum.profilepost;

import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.PageResponse;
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

/**
 * Profile wall: members write short public posts on each other's profile,
 * like them and staff can remove rule-breaking ones (audited).
 */
@Service
public class ProfilePostService {

    private static final int EXCERPT_LENGTH = 120;

    private final WallStores stores;
    private final UserService userService;
    private final NotificationService notificationService;
    private final ModerationService moderationService;
    private final IsolationService isolationService;
    private final MentionService mentionService;
    private final com.serenity.forum.user.SettingsService settingsService;

    public ProfilePostService(WallStores stores, UserService userService, NotificationService notificationService,
            ModerationService moderationService, IsolationService isolationService, MentionService mentionService,
            com.serenity.forum.user.SettingsService settingsService) {
        this.stores = stores;
        this.userService = userService;
        this.notificationService = notificationService;
        this.moderationService = moderationService;
        this.isolationService = isolationService;
        this.mentionService = mentionService;
        this.settingsService = settingsService;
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
     * Writes on a member's wall. Silenced members cannot write and the owner
     * gets a notification unless the post is their own.
     */
    @Transactional
    public ProfilePostDto write(String ownerUsername, String authorUsername, CreateProfilePostRequest request) {
        ForumUser owner = userService.requireUser(ownerUsername);
        ForumUser author = userService.requireUser(authorUsername);
        if (author.isMuted()) {
            throw new ForbiddenException("Estás silenciado y no puedes escribir en los muros.");
        }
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
        stores.likes().deleteByPostId(postId);
        stores.posts().delete(post);
        if (!isAuthor) {
            moderationService.log(requesterUsername, ModAction.DELETE_PROFILE_POST, "MURO",
                    post.getOwner().getUsername(), "Publicación de " + post.getAuthor().getUsername());
        }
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
        return new ProfilePostDto(post.getId(), author, post.getBody(), post.getLikeCount(), likedByMe,
                post.getCreatedAt());
    }

    private String excerpt(String text) {
        String singleLine = text.replaceAll("\\s+", " ").trim();
        return singleLine.length() <= EXCERPT_LENGTH ? singleLine : singleLine.substring(0, EXCERPT_LENGTH) + "…";
    }
}
