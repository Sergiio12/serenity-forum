package com.serenity.forum.post;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.Pagination;
import com.serenity.forum.moderation.QuarantinedPostDto;

import java.util.List;
import java.util.Map;
import com.serenity.forum.moderation.ModerationService;
import com.serenity.forum.moderation.ModAction;
import com.serenity.forum.moderation.PermissionCatalog;
import com.serenity.forum.moderation.PermissionService;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.Notice;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.MemberCardDto;
import com.serenity.forum.user.UserRepository;
import com.serenity.forum.thread.ForumThreadRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;

/**
 * Tools over single messages: staff pinning and spam flagging, plus the
 * best-answer marking used by question threads (Discourse "solved").
 */
@Service
public class PostModerationService {

    /** Target type of every audited action about a message, shared with the spam flag. */
    private static final String TARGET_POST = "MENSAJE";

    private final PostRepository postRepository;
    private final ForumThreadRepository threadRepository;
    private final UserRepository userRepository;
    private final PermissionService permissionService;
    private final ModerationService moderationService;
    private final NotificationService notificationService;
    private final com.serenity.forum.user.UserMapper userMapper;
    private final PostService postService;
    private final com.serenity.forum.thread.ReplyPublisher publisher;

    @java.lang.SuppressWarnings("checkstyle:ParameterNumber")
    public PostModerationService(PostRepository postRepository, ForumThreadRepository threadRepository,
            UserRepository userRepository, PermissionService permissionService, ModerationService moderationService,
            NotificationService notificationService, com.serenity.forum.user.UserMapper userMapper,
            PostService postService, com.serenity.forum.thread.ReplyPublisher publisher) {
        this.publisher = publisher;
        this.postRepository = postRepository;
        this.threadRepository = threadRepository;
        this.userRepository = userRepository;
        this.permissionService = permissionService;
        this.moderationService = moderationService;
        this.notificationService = notificationService;
        this.userMapper = userMapper;
        this.postService = postService;
    }

    /**
     * Toggles the pinned flag of a message; pinned posts lead the thread.
     */
    @Transactional
    public PinResultDto togglePin(long postId, String moderatorUsername) {
        permissionService.require(moderatorUsername, PermissionCatalog.POSTS);
        Post post = postRepository.findWithRelationsById(postId)
                .orElseThrow(() -> new NotFoundException("Mensaje", postId));
        boolean pinned = !post.isPinned();
        post.setPinned(pinned);
        post.setPinnedAt(pinned ? Instant.now() : null);
        postRepository.save(post);
        moderationService.log(moderatorUsername, ModAction.PIN_POST, TARGET_POST, "Mensaje #" + postId,
                (pinned ? "Fijado" : "Dejado de fijar") + " en «" + post.getThread().getTitle() + "»");
        return new PinResultDto(postId, pinned);
    }

    /**
     * Marks a reply as the best answer of its thread. Only the thread author
     * or the staff may choose it; the reply's author is notified.
     */
    @Transactional
    public com.serenity.forum.thread.BestAnswerDto setBestAnswer(long threadId, long postId, String actorUsername) {
        ForumThread thread = requireThread(threadId);
        ForumUser actor = requireUser(actorUsername);
        requireOwnership(thread, actor);
        Post post = postRepository.findWithRelationsById(postId)
                .orElseThrow(() -> new NotFoundException("Mensaje", postId));
        if (!post.getThread().getId().equals(thread.getId())) {
            throw new BadRequestException("Ese mensaje no pertenece al hilo.");
        }
        thread.setBestAnswerPostId(postId);
        threadRepository.save(thread);
        moderationService.log(actorUsername, ModAction.BEST_ANSWER, "HILO", thread.getTitle(),
                "Solución marcada: mensaje #" + postId);
        if (!post.getAuthor().getId().equals(actor.getId())) {
            notificationService.notify(post.getAuthor(), actor, NotificationType.SOLUTION, thread.getId(),
                    post.getId(), thread.getTitle(),
                    Notice.of("Tu mensaje fue marcado como solución en «{0}».", thread.getTitle()));
        }
        return new com.serenity.forum.thread.BestAnswerDto(thread.getId(), postId);
    }

    /**
     * Clears the best answer of a thread.
     */
    @Transactional
    public com.serenity.forum.thread.BestAnswerDto clearBestAnswer(long threadId, String actorUsername) {
        ForumThread thread = requireThread(threadId);
        ForumUser actor = requireUser(actorUsername);
        requireOwnership(thread, actor);
        thread.setBestAnswerPostId(null);
        threadRepository.save(thread);
        moderationService.log(actorUsername, ModAction.BEST_ANSWER, "HILO", thread.getTitle(),
                "Solución retirada");
        return new com.serenity.forum.thread.BestAnswerDto(thread.getId(), null);
    }

    private ForumThread requireThread(long threadId) {
        return threadRepository.findById(threadId)
                .orElseThrow(() -> new NotFoundException("Hilo", threadId));
    }

    private Post requirePost(long postId) {
        return postRepository.findById(postId)
                .orElseThrow(() -> new com.serenity.forum.common.NotFoundException("Mensaje", postId));
    }

    private ForumUser requireUser(String username) {
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
    }

    /** The author of the thread or whoever holds {@code moderation.posts} (B-74). */
    private void requireOwnership(ForumThread thread, ForumUser actor) {
        boolean isAuthor = thread.getAuthor().getId().equals(actor.getId());
        if (!isAuthor && !permissionService.has(actor, PermissionCatalog.POSTS)) {
            throw new ForbiddenException("Solo el autor del hilo o el equipo pueden marcar la solución.");
        }
    }

    /**
     * The anti-spam quarantine queue: first messages of fresh accounts,
     * oldest first, with the thread they belong to.
     */
    @Transactional(readOnly = true)
    public List<QuarantinedPostDto> quarantineQueue() {
        List<Post> held = postRepository.findByQuarantinedTrueOrderByCreatedAtAsc(Pagination.staffList());
        // The author cards of the whole queue come from one read of their
        // settings: the queue used to cost one statement per held message.
        Map<Long, MemberCardDto> authors = userMapper.toCards(held.stream().map(Post::getAuthor).toList());
        return held.stream()
                .map(post -> toQuarantineDto(post, authors.get(post.getAuthor().getId())))
                .toList();
    }

    /**
     * Approves a quarantined message: it becomes visible to the community and
     * the author learns it, with a link to the message now everybody can see.
     */
    @Transactional
    public void approveQuarantined(long postId, String moderatorUsername) {
        Post post = requirePost(postId);
        if (!post.isQuarantined()) {
            return;
        }
        post.setQuarantined(false);
        postRepository.save(post);
        // Now that it can be read, the message counts: thread and author
        // counters, activity stamp, watchers and mentions, all deferred until now.
        publisher.release(post);
        moderationService.log(moderatorUsername, ModAction.POST_APPROVED, TARGET_POST,
                "Mensaje #" + postId + " de " + post.getAuthor().getUsername(),
                "Aprobado desde la cuarentena · en «" + post.getThread().getTitle() + "»");
        notificationService.notify(post.getAuthor(), requireUser(moderatorUsername),
                NotificationType.THREAD_MODERATED, post.getThread().getId(), post.getId(),
                post.getThread().getTitle(),
                Notice.of("Tu mensaje en «{0}» ya es visible para todo el foro.", post.getThread().getTitle()));
    }

    /**
     * Rejects a quarantined message: it is removed and the author is warned
     * through the safety notice channel. The removal goes through the ordinary
     * message deletion so the counters of the author and of the thread stay
     * straight and an opening message takes its thread with it.
     */
    @Transactional
    public void rejectQuarantined(long postId, String moderatorUsername) {
        Post post = requirePost(postId);
        if (!post.isQuarantined()) {
            return;
        }
        // The moderator is the actor: with the author in both seats the
        // notification counted as self-addressed and was silently dropped, so
        // the notice the quarantine promises never reached anybody. No message
        // id here —the message is about to go and the thread may go with it.
        notificationService.notify(post.getAuthor(), requireUser(moderatorUsername),
                NotificationType.THREAD_MODERATED, post.getThread().getId(), post.getThread().getTitle(),
                Notice.of("Tu mensaje en «{0}» no superó la revisión del equipo y fue retirado.",
                        post.getThread().getTitle()));
        postService.remove(post);
        moderationService.log(moderatorUsername, ModAction.POST_REJECTED, TARGET_POST,
                "Mensaje #" + postId + " de " + post.getAuthor().getUsername(),
                "Rechazado desde la cuarentena · en «" + post.getThread().getTitle() + "»");
    }

    private QuarantinedPostDto toQuarantineDto(Post post, MemberCardDto author) {
        return new QuarantinedPostDto(post.getId(), post.getPublicKey(), post.getThread().getId(),
                post.getThread().getPublicKey(), post.getThread().getTitle(), author,
                post.getContent(), post.getCreatedAt(), post.isSensitiveContent());
    }
}
