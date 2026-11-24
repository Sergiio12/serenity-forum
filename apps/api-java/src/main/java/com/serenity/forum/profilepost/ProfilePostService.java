package com.serenity.forum.profilepost;

import com.serenity.forum.common.Pagination;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.common.WriteAccess;
import com.serenity.forum.access.AuditService;
import com.serenity.forum.audit.AuditActors;
import com.serenity.forum.moderation.ModerationService;
import com.serenity.forum.moderation.ContentAuthority;
import com.serenity.forum.moderation.ModAction;
import com.serenity.forum.moderation.IsolationService;
import com.serenity.forum.mention.MentionService;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.Notice;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.automod.WordFilterService;
import com.serenity.forum.safety.SafetySignalService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.MemberCardDto;
import com.serenity.forum.user.UserService;
import org.springframework.data.domain.Page;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Stream;

/**
 * Profile wall: members write short public posts on each other's profile,
 * like them and staff can remove rule-breaking ones (audited).
 */
@Service
public class ProfilePostService {

    private static final int EXCERPT_LENGTH = 120;

    /** Usernames shown in the "… likes this." strip before collapsing to a count. */
    private static final int LIKER_NAMES_SHOWN = 5;

    /** A like undone and redone on a wall rings once a day at most (S-79). */
    static final Duration LIKE_BELL_WINDOW = Duration.ofHours(24);

    private final WallStores stores;
    private final UserService userService;
    private final NotificationService notificationService;
    private final ModerationService moderationService;
    private final IsolationService isolationService;
    private final MentionService mentionService;
    private final com.serenity.forum.user.SettingsService settingsService;
    private final AuditService audit;
    private final SafetySignalService safety;
    private final WordFilterService wordFilters;
    private final ContentAuthority authority;

    @java.lang.SuppressWarnings("checkstyle:ParameterNumber")
    public ProfilePostService(WallStores stores, UserService userService, NotificationService notificationService,
            ModerationService moderationService, IsolationService isolationService, MentionService mentionService,
            com.serenity.forum.user.SettingsService settingsService, AuditService audit, SafetySignalService safety,
            WordFilterService wordFilters, ContentAuthority authority) {
        this.authority = authority;
        this.safety = safety;
        this.wordFilters = wordFilters;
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
        // The viewer is read once for the whole page, not once per message.
        Long viewerId = viewerUsername == null ? null : userService.requireUser(viewerUsername).getId();
        Page<ProfilePost> rows = stores.posts()
                .findWallOf(ownerUsername, Pagination.limited(page, size));
        return new PageResponse<>(render(rows.getContent(), viewerId), rows.getNumber(), rows.getSize(),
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
            throw new ForbiddenException("Estás aislado: no puedes escribir en el perfil de {0}.",
                    owner.getUsername());
        }
        if (!settingsService.acceptsWallPosts(owner, author)) {
            throw new ForbiddenException("{0} no acepta publicaciones en su muro.", owner.getUsername());
        }
        // The wall has no quarantine: the filters refuse here what they would hold in a thread.
        wordFilters.refuseIfMatched(request.body(), author);
        ProfilePost post = stores.posts().save(new ProfilePost(owner, author, request.body().trim(), Instant.now()));
        notificationService.notifyOnProfile(owner, author, NotificationType.PROFILE_POST, owner.getUsername(),
                Notice.of("{0} ha escrito en tu perfil: {1}", author.getUsername(), excerpt(post.getBody())));
        mentionService.notifyMentionsOnProfile(post.getBody(), author, owner.getUsername());
        ProfilePostDto dto = toDto(post, author);
        return safety.screenWallPost(post) ? dto.withSupportOffered() : dto;
    }

    /**
     * Toggles the like of the logged-in member on a profile post.
     */
    @Transactional
    public ProfilePostDto toggleLike(long postId, String username) {
        ProfilePost post = stores.posts().findByIdForUpdate(postId)
                .orElseThrow(() -> new NotFoundException("Publicación", postId));
        ForumUser user = userService.requireUser(username);
        var existing = stores.likes().findByPostIdAndUserId(postId, user.getId());
        if (existing.isPresent()) {
            stores.likes().delete(existing.get());
            post.setLikeCount(Math.max(0, post.getLikeCount() - 1));
        } else {
            requireMayLike(user, post.getAuthor(), post.getOwner());
            stores.likes().save(new ProfilePostLike(post, user, Instant.now()));
            post.setLikeCount(post.getLikeCount() + 1);
            // The bell rings for whoever wrote the words, not for the wall they
            // are on (S-96): a like on your note in somebody else's profile is
            // yours to hear about.
            notificationService.notifyOncePerOnProfile(post.getAuthor(), user, NotificationType.LIKE,
                    LIKE_BELL_WINDOW, post.getOwner().getUsername(),
                    Notice.of("A {0} le gusta tu publicación en el perfil.", user.getUsername()));
        }
        stores.posts().save(post);
        return toDto(post, user);
    }

    /**
     * Comments on a wall post. Suspended, silenced or isolated members cannot
     * comment, nor can somebody the post author or the wall owner ignores
     * (S-35: ignoring closes every door, and a comment under your own words
     * is the most direct one); the post author is notified (unless the
     * commenter is the author).
     */
    @Transactional
    public ProfilePostDto comment(long postId, String commenterUsername, CreateProfileCommentRequest request) {
        ProfilePost post = requirePost(postId);
        ForumUser commenter = userService.requireUser(commenterUsername);
        WriteAccess.requireWritable(commenter);
        ForumUser postAuthor = post.getAuthor();
        boolean ownWords = postAuthor.getId().equals(commenter.getId());
        // One refusal for isolation and for ignoring: the commenter learns
        // nothing about which of the two closed the door.
        if ((!ownWords && isolationService.blocks(commenter, postAuthor))
                || settingsService.turnsAway(postAuthor, commenter)
                || settingsService.turnsAway(post.getOwner(), commenter)) {
            throw new ForbiddenException("No puedes comentar en esta publicación.");
        }
        wordFilters.refuseIfMatched(request.body(), commenter);
        ProfilePostComment saved = stores.comments()
                .save(new ProfilePostComment(post, commenter, request.body().trim(), Instant.now()));
        if (!postAuthor.getId().equals(commenter.getId())) {
            notificationService.notifyOnProfile(postAuthor, commenter, NotificationType.PROFILE_REPLY,
                    post.getOwner().getUsername(), Notice.of("{0} ha comentado tu publicación: {1}",
                            commenter.getUsername(), excerpt(saved.getBody())));
        }
        mentionService.notifyMentionsOnProfile(saved.getBody(), commenter, post.getOwner().getUsername());
        ProfilePostDto dto = toDto(post, commenter);
        return safety.screenWallComment(saved) ? dto.withSupportOffered() : dto;
    }

    /**
     * Toggles the like of the logged-in member on a wall post comment.
     */
    @Transactional
    public ProfilePostCommentDto toggleCommentLike(long commentId, String username) {
        ProfilePostComment comment = stores.comments().findByIdForUpdate(commentId)
                .orElseThrow(() -> new NotFoundException("Comentario", commentId));
        ForumUser user = userService.requireUser(username);
        var existing = stores.commentLikes().findByCommentIdAndUserId(commentId, user.getId());
        if (existing.isPresent()) {
            stores.commentLikes().delete(existing.get());
            comment.setLikeCount(Math.max(0, comment.getLikeCount() - 1));
        } else {
            requireMayLike(user, comment.getAuthor(), comment.getPost().getOwner());
            stores.commentLikes().save(new ProfilePostCommentLike(comment, user, Instant.now()));
            comment.setLikeCount(comment.getLikeCount() + 1);
            if (!comment.getAuthor().getId().equals(user.getId())) {
                notificationService.notifyOncePerOnProfile(comment.getAuthor(), user, NotificationType.LIKE,
                        LIKE_BELL_WINDOW, comment.getPost().getOwner().getUsername(),
                        Notice.of("A {0} le gusta tu comentario.", user.getUsername()));
            }
        }
        stores.comments().save(comment);
        return toCommentDto(comment, user);
    }

    /**
     * Edits a profile post: its author or a holder of the content moderation
     * permission. Edits of another author's words are audited.
     */
    @Transactional
    public ProfilePostDto edit(long postId, String requesterUsername, UpdateProfilePostRequest request) {
        ProfilePost post = requirePost(postId);
        ForumUser requester = userService.requireUser(requesterUsername);
        boolean isAuthor = post.getAuthor().getId().equals(requester.getId());
        authority.requireAuthorOrModerator(post.getAuthor(), requester,
                "Solo el autor o el equipo pueden editar esta publicación.");
        wordFilters.refuseIfMatched(request.body(), requester);
        post.setBody(request.body().trim());
        stores.posts().save(post);
        if (!isAuthor) {
            moderationService.log(requesterUsername, ModAction.EDIT_PROFILE_POST, "MURO",
                    post.getOwner().getUsername(),
                    "Publicación de " + post.getAuthor().getUsername() + " editada por moderación");
        }
        // The lexicon reads the edit as it read the publication (S-111): the
        // card goes to the author, never to a staff editor.
        boolean support = safety.screenWallPost(post);
        ProfilePostDto dto = toDto(post, requester);
        return support && isAuthor ? dto.withSupportOffered() : dto;
    }

    /**
     * Removes a profile post: its author, the member whose wall it sits on
     * (S-95: your profile is your space), or a content moderator. Only the
     * moderator's deletion of someone else's content is logged as moderation.
     */
    @Transactional
    public void delete(long postId, String requesterUsername) {
        ProfilePost post = requirePost(postId);
        ForumUser requester = userService.requireUser(requesterUsername);
        boolean isAuthor = post.getAuthor().getId().equals(requester.getId());
        boolean isOwner = post.getOwner().getId().equals(requester.getId());
        if (!isAuthor && !isOwner) {
            authority.requireAuthorOrModerator(post.getAuthor(), requester,
                    "Solo el autor, el dueño del perfil o el equipo pueden eliminar esta publicación.");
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
        if (!isAuthor && !isOwner) {
            moderationService.log(requesterUsername, ModAction.DELETE_PROFILE_POST, "MURO",
                    post.getOwner().getUsername(), "Publicación de " + post.getAuthor().getUsername());
        }
        audit.record(requesterUsername, "record_deleted", "Publicación de muro " + postId + " borrada");
    }

    /**
     * A like is a small knock on somebody's door (S-96): members the author
     * or the wall owner ignores, and members staff isolated from the author,
     * cannot leave one. One sentence for every case, so nobody learns which
     * door is closed. Liking your own words is pointless but harmless.
     */
    private void requireMayLike(ForumUser user, ForumUser author, ForumUser owner) {
        if (author.getId().equals(user.getId())) {
            return;
        }
        if (isolationService.blocks(user, author) || settingsService.turnsAway(author, user)
                || settingsService.turnsAway(owner, user)) {
            throw new ForbiddenException("No puedes reaccionar a esta publicación.");
        }
    }

    private ProfilePost requirePost(long postId) {
        return stores.posts().findById(postId)
                .orElseThrow(() -> new NotFoundException("Publicación", postId));
    }

    private ProfilePostDto toDto(ProfilePost post, ForumUser viewer) {
        return render(List.of(post), viewer == null ? null : viewer.getId()).get(0);
    }

    private ProfilePostCommentDto toCommentDto(ProfilePostComment comment, ForumUser viewer) {
        Map<Long, MemberCardDto> cards = userService.toCards(List.of(comment.getAuthor()));
        return renderComments(List.of(comment), viewer == null ? null : viewer.getId(), cards).get(0);
    }

    /**
     * Renders a page of wall posts in a fixed number of statements, whatever
     * its size: the comments of every post, the likes of every post, the likes
     * of every comment and the settings behind every author card are each read
     * in one query. Before, each post cost its comments, its likers, the
     * viewer's like and one settings row per card —and each comment the same
     * again—, so a wall of ten posts ran past fifty statements.
     */
    private List<ProfilePostDto> render(List<ProfilePost> posts, Long viewerId) {
        if (posts.isEmpty()) {
            return List.of();
        }
        List<Long> postIds = posts.stream().map(ProfilePost::getId).toList();
        List<ProfilePostComment> comments = stores.comments().findByPostIds(postIds);
        Map<Long, MemberCardDto> cards = userService.toCards(Stream.concat(
                posts.stream().map(ProfilePost::getAuthor),
                comments.stream().map(ProfilePostComment::getAuthor)).toList());
        Map<Long, LikeSummary> likes = summarize(stores.likes().findByPostIds(postIds),
                like -> like.getPost().getId(), ProfilePostLike::getUser, viewerId);
        // renderComments keeps the order given, so the i-th rendering belongs
        // to the i-th entity and can be grouped under its post.
        List<ProfilePostCommentDto> renderedComments = renderComments(comments, viewerId, cards);
        Map<Long, List<ProfilePostCommentDto>> commentsByPost = new HashMap<>();
        for (int i = 0; i < comments.size(); i++) {
            commentsByPost.computeIfAbsent(comments.get(i).getPost().getId(), id -> new ArrayList<>())
                    .add(renderedComments.get(i));
        }
        List<ProfilePostDto> rendered = new ArrayList<>(posts.size());
        for (ProfilePost post : posts) {
            LikeSummary summary = likes.getOrDefault(post.getId(), LikeSummary.NONE);
            rendered.add(new ProfilePostDto(post.getId(), post.getPublicKey(), cards.get(post.getAuthor().getId()),
                    post.getBody(), post.getLikeCount(), summary.likedByViewer(), summary.usernames(),
                    commentsByPost.getOrDefault(post.getId(), List.of()), post.getCreatedAt(), false));
        }
        return rendered;
    }

    /** The comments given, in the order given, with their likes read in one query. */
    private List<ProfilePostCommentDto> renderComments(List<ProfilePostComment> comments, Long viewerId,
            Map<Long, MemberCardDto> cards) {
        if (comments.isEmpty()) {
            return List.of();
        }
        Map<Long, LikeSummary> likes = summarize(
                stores.commentLikes().findByCommentIds(comments.stream().map(ProfilePostComment::getId).toList()),
                like -> like.getComment().getId(), ProfilePostCommentLike::getUser, viewerId);
        List<ProfilePostCommentDto> rendered = new ArrayList<>(comments.size());
        for (ProfilePostComment comment : comments) {
            LikeSummary summary = likes.getOrDefault(comment.getId(), LikeSummary.NONE);
            rendered.add(new ProfilePostCommentDto(comment.getId(), comment.getPublicKey(),
                    cards.get(comment.getAuthor().getId()), comment.getBody(), comment.getLikeCount(),
                    summary.likedByViewer(), summary.usernames(), comment.getCreatedAt()));
        }
        return rendered;
    }

    /**
     * Folds the likes of many targets, oldest first, into one summary per
     * target: whether the viewer is among them and the first usernames the
     * "… likes this." strip shows.
     */
    private static <L> Map<Long, LikeSummary> summarize(List<L> likes, Function<L, Long> targetOf,
            Function<L, ForumUser> userOf, Long viewerId) {
        Map<Long, List<String>> names = new HashMap<>();
        Set<Long> liked = new HashSet<>();
        for (L like : likes) {
            Long target = targetOf.apply(like);
            ForumUser user = userOf.apply(like);
            List<String> shown = names.computeIfAbsent(target, id -> new ArrayList<>());
            if (shown.size() < LIKER_NAMES_SHOWN) {
                shown.add(user.getUsername());
            }
            if (viewerId != null && viewerId.equals(user.getId())) {
                liked.add(target);
            }
        }
        Map<Long, LikeSummary> summaries = new HashMap<>();
        names.forEach((target, shown) -> summaries.put(target,
                new LikeSummary(liked.contains(target), List.copyOf(shown))));
        return summaries;
    }

    /** What a post or comment shows about its likes besides the count it already stores. */
    private record LikeSummary(boolean likedByViewer, List<String> usernames) {
        static final LikeSummary NONE = new LikeSummary(false, List.of());
    }

    private String excerpt(String text) {
        String singleLine = text.replaceAll("\\s+", " ").trim();
        return singleLine.length() <= EXCERPT_LENGTH ? singleLine : singleLine.substring(0, EXCERPT_LENGTH) + "…";
    }
}
