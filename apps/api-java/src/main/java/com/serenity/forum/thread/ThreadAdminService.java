package com.serenity.forum.thread;

import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.category.Category;
import com.serenity.forum.category.CategoryRepository;
import com.serenity.forum.access.AuditService;
import com.serenity.forum.moderation.ContentAuthority;
import com.serenity.forum.moderation.ModAction;
import com.serenity.forum.moderation.ModerationService;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.Notice;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.post.Post;
import com.serenity.forum.post.PostRepository;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;

/**
 * Staff-only thread management: fixing, closing, renaming, moving and soft deletion.
 * Every action is recorded in the moderation audit log.
 */
@Service
public class ThreadAdminService {

    private static final String TARGET_THREAD = "HILO";

    private final ForumThreadRepository threadRepository;
    private final PostRepository postRepository;
    private final CategoryRepository categoryRepository;
    private final UserRepository userRepository;
    private final ModerationService moderationService;
    private final NotificationService notificationService;
    private final ThreadService threadService;
    private final AuditService audit;
    private final ContentAuthority authority;

    @java.lang.SuppressWarnings("checkstyle:ParameterNumber")
    public ThreadAdminService(ForumThreadRepository threadRepository, PostRepository postRepository,
            CategoryRepository categoryRepository, UserRepository userRepository,
            ModerationService moderationService, NotificationService notificationService,
            ThreadService threadService, AuditService audit, ContentAuthority authority) {
        this.authority = authority;
        this.threadRepository = threadRepository;
        this.postRepository = postRepository;
        this.categoryRepository = categoryRepository;
        this.userRepository = userRepository;
        this.moderationService = moderationService;
        this.notificationService = notificationService;
        this.threadService = threadService;
        this.audit = audit;
    }

    /**
     * Fixes or closes a thread.
     */
    @Transactional
    public ThreadListItemDto moderate(Long threadId, String username, ModerateThreadRequest request) {
        ForumThread thread = requireThread(threadId);
        requireStaff(username);
        thread.setSticky(request.sticky());
        thread.setLocked(request.locked());
        moderationService.log(username, ModAction.STICKY_THREAD, TARGET_THREAD, thread.getTitle(),
                (request.sticky() ? "fijado" : "desfijado") + " / " + (request.locked() ? "cerrado" : "abierto"));
        return threadService.toListItem(thread);
    }

    /**
     * Renames a thread.
     */
    @Transactional
    public ThreadDetailDto rename(Long threadId, String username, String title) {
        ForumThread thread = requireThread(threadId);
        requireStaff(username);
        String previous = thread.getTitle();
        thread.setTitle(title);
        moderationService.log(username, ModAction.RENAME_THREAD, TARGET_THREAD, thread.getId() + "",
                "\"" + previous + "\" → \"" + title + "\"");
        notifyAuthor(thread, username, NotificationType.THREAD_MODERATED,
                Notice.of("Tu hilo «{0}» ha sido renombrado a «{1}».", previous, title));
        return threadService.get(threadId, username, 0, ThreadService.DEFAULT_PAGE_SIZE);
    }

    /**
     * Moves a thread to another board.
     */
    @Transactional
    public ThreadDetailDto move(Long threadId, String username, String categorySlug) {
        ForumThread thread = requireThread(threadId);
        requireStaff(username);
        Category destination = categoryRepository.findBySlug(categorySlug)
                .orElseThrow(() -> new NotFoundException("Foro", categorySlug));
        thread.setCategory(destination);
        moderationService.log(username, ModAction.MOVE_THREAD, TARGET_THREAD, thread.getTitle(),
                "→ " + destination.getName());
        notifyAuthor(thread, username, NotificationType.THREAD_MODERATED,
                Notice.of("Tu hilo «{0}» se ha movido a {1}.", thread.getTitle(), destination.getName()));
        return threadService.get(threadId, username, 0, ThreadService.DEFAULT_PAGE_SIZE);
    }

    /**
     * Hides a thread from the community: recoverable by staff, and nothing leaves
     * the database.
     *
     * <p>The messages go with the thread, at one shared instant. Two reasons: a
     * live message of a hidden thread could still be reached by identifier, and
     * the moderation queue renders a report by reading the thread of the reported
     * message —a thread the visibility filter no longer loads—. And the shared
     * instant is the mark that tells a restore which messages came with the thread
     * and which ones their authors had deleted before: only the first come back.</p>
     *
     * <p>The counters of the authors follow the visibility, recalculated from the
     * messages that remain instead of adjusting deltas: same rule as deleting a
     * message one by one.</p>
     */
    @Transactional
    public ThreadListItemDto softDelete(Long threadId, String username, String reason) {
        ForumThread thread = requireThread(threadId);
        ForumUser staff = requireStaff(username);
        Instant moment = Instant.now();
        List<Post> messages = postRepository.findByThreadId(threadId);
        thread.markDeleted(staff.getId(), moment);
        messages.forEach(message -> message.markDeleted(staff.getId(), moment));
        recount(messages.stream().map(message -> message.getAuthor().getId()).distinct().toList());
        moderationService.log(username, ModAction.DELETE_THREAD, TARGET_THREAD, thread.getTitle(), reason);
        audit.record(username, "record_deleted", "Hilo " + threadId + " borrado por la moderación");
        notifyAuthor(thread, username, NotificationType.THREAD_MODERATED,
                Notice.of("Tu hilo «{0}» ha sido eliminado por la moderación.", thread.getTitle()));
        return threadService.toListItem(thread);
    }

    /**
     * Brings a hidden thread back, with the messages that left with it and the
     * counters of their authors recalculated. Messages deleted on their own —by
     * their author, or by the moderation queue— stay deleted.
     */
    @Transactional
    public ThreadListItemDto restore(Long threadId, String username) {
        // The thread is hidden, so the ordinary load does not see it: this is one
        // of the two doors the visibility filter leaves open for the staff.
        ForumThread thread = threadRepository.findIncludingHidden(threadId)
                .orElseThrow(() -> new NotFoundException("Hilo", threadId));
        requireStaff(username);
        Instant moment = thread.getDeletedAt();
        if (moment != null) {
            List<Post> messages = postRepository.findDeletedWithThreadAt(threadId, moment);
            // The authors are collected before restoring anything: once the
            // messages are visible again, the query that looks for the ones hidden
            // at this instant no longer finds them.
            List<Long> authorIds = postRepository.findAuthorIdsDeletedWithThreadAt(threadId, moment);
            messages.forEach(Post::markRestored);
            recount(authorIds);
        }
        thread.markRestored();
        moderationService.log(username, ModAction.RESTORE_THREAD, TARGET_THREAD, thread.getTitle(), null);
        audit.record(username, "record_restored", "Hilo " + threadId + " restaurado");
        return threadService.toListItem(thread);
    }

    /**
     * Recalculates the profile counters of a set of authors from the messages that
     * are still visible. Recalculating instead of adding and subtracting keeps the
     * counters right whichever path hid the content, and repairs any drift left
     * behind by the ones that came before.
     */
    private void recount(List<Long> authorIds) {
        for (Long authorId : authorIds) {
            userRepository.findById(authorId).ifPresent(author -> {
                author.setPostCount(postRepository.countByAuthorIdAndQuarantinedFalse(authorId));
                author.setLikesReceived(postRepository.sumLikeCountByAuthorId(authorId));
            });
        }
    }

    private void notifyAuthor(ForumThread thread, String moderatorUsername, NotificationType type,
            Notice message) {
        notificationService.notify(thread.getAuthor(), userRepository.findByUsername(moderatorUsername)
                .orElse(null), type, thread.getId(), thread.getTitle(), message);
    }

    private ForumThread requireThread(Long threadId) {
        return threadRepository.findById(threadId)
                .orElseThrow(() -> new NotFoundException("Hilo", threadId));
    }

    /** Whoever holds {@code moderation.posts} (B-74): the staff by default, a member by grant. */
    private ForumUser requireStaff(String username) {
        ForumUser staff = userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        authority.requireModerator(staff);
        return staff;
    }
}
