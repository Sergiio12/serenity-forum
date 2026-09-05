package com.serenity.forum.thread;

import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.forum.Category;
import com.serenity.forum.forum.CategoryRepository;
import com.serenity.forum.moderation.ModAction;
import com.serenity.forum.moderation.ModerationService;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Staff-only thread management: fixing, closing, renaming, moving and soft deletion.
 * Every action is recorded in the moderation audit log.
 */
@Service
public class ThreadAdminService {

    private static final String TARGET_THREAD = "HILO";

    private final ForumThreadRepository threadRepository;
    private final CategoryRepository categoryRepository;
    private final UserRepository userRepository;
    private final ModerationService moderationService;
    private final NotificationService notificationService;
    private final ThreadService threadService;

    public ThreadAdminService(ForumThreadRepository threadRepository, CategoryRepository categoryRepository,
            UserRepository userRepository, ModerationService moderationService,
            NotificationService notificationService, ThreadService threadService) {
        this.threadRepository = threadRepository;
        this.categoryRepository = categoryRepository;
        this.userRepository = userRepository;
        this.moderationService = moderationService;
        this.notificationService = notificationService;
        this.threadService = threadService;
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
                "Tu hilo «" + previous + "» ha sido renombrado a «" + title + "».");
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
                "Tu hilo «" + thread.getTitle() + "» se ha movido a " + destination.getName() + ".");
        return threadService.get(threadId, username, 0, ThreadService.DEFAULT_PAGE_SIZE);
    }

    /**
     * Soft deletes a thread: hidden for members, recoverable by staff.
     */
    @Transactional
    public ThreadListItemDto softDelete(Long threadId, String username, String reason) {
        ForumThread thread = requireThread(threadId);
        requireStaff(username);
        thread.setDeleted(true);
        moderationService.log(username, ModAction.DELETE_THREAD, TARGET_THREAD, thread.getTitle(), reason);
        notifyAuthor(thread, username, NotificationType.THREAD_MODERATED,
                "Tu hilo «" + thread.getTitle() + "» ha sido eliminado por la moderación.");
        return threadService.toListItem(thread);
    }

    /**
     * Restores a previously soft deleted thread.
     */
    @Transactional
    public ThreadListItemDto restore(Long threadId, String username) {
        ForumThread thread = requireThread(threadId);
        requireStaff(username);
        thread.setDeleted(false);
        moderationService.log(username, ModAction.RESTORE_THREAD, TARGET_THREAD, thread.getTitle(), null);
        return threadService.toListItem(thread);
    }

    private void notifyAuthor(ForumThread thread, String moderatorUsername, NotificationType type,
            String message) {
        notificationService.notify(thread.getAuthor(), userRepository.findByUsername(moderatorUsername)
                .orElse(null), type, thread.getId(), thread.getTitle(), message);
    }

    private ForumThread requireThread(Long threadId) {
        return threadRepository.findById(threadId)
                .orElseThrow(() -> new NotFoundException("Hilo", threadId));
    }

    private void requireStaff(String username) {
        ForumUser staff = userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        if (!staff.isStaff()) {
            throw new ForbiddenException("Solo el equipo de moderación puede moderar hilos.");
        }
    }
}
