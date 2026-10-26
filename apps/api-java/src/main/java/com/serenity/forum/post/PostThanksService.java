package com.serenity.forum.post;

import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.moderation.IsolationService;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.Notice;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.security.PostingRateGuard;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import java.time.Instant;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Toggles independent thanks on messages. A thanks has its own row and counter,
 * so it can coexist with any of the six reactions a member may have chosen.
 */
@Service
public class PostThanksService {

    private final PostingRateGuard flood;
    private final PostRepository postRepository;
    private final PostThanksRepository thanksRepository;
    private final UserRepository userRepository;
    private final NotificationService notificationService;
    private final IsolationService isolationService;

    public PostThanksService(PostRepository postRepository, PostThanksRepository thanksRepository,
            UserRepository userRepository, NotificationService notificationService,
            IsolationService isolationService, PostingRateGuard flood) {
        this.flood = flood;
        this.postRepository = postRepository;
        this.thanksRepository = thanksRepository;
        this.userRepository = userRepository;
        this.notificationService = notificationService;
        this.isolationService = isolationService;
    }

    /** Toggles the caller's thanks and returns the fresh counter. */
    @Transactional
    public ThanksResultDto thank(Long postId, String username) {
        Post post = postRepository.findWithRelationsById(postId)
                .orElseThrow(() -> new NotFoundException("Mensaje", postId));
        ForumUser member = userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        PostVisibility.require(post, member);
        ForumUser author = post.getAuthor();
        if (author.getId().equals(member.getId())) {
            throw new ForbiddenException("No puedes agradecer tu propio mensaje.");
        }
        if (isolationService.blocks(member, author)) {
            throw new ForbiddenException("Estás aislado: no puedes interactuar con {0}.", author.getUsername());
        }

        flood.checkSocial(member.getUsername());
        var existing = thanksRepository.findByPostIdAndUserId(postId, member.getId());
        if (existing.isPresent()) {
            thanksRepository.deleteByPostIdAndUserId(postId, member.getId());
            post.setThanksCount(Math.max(0, post.getThanksCount() - 1));
            return new ThanksResultDto(post.getThanksCount(), false);
        }

        thanksRepository.save(new PostThanks(post, member, Instant.now()));
        post.setThanksCount(post.getThanksCount() + 1);
        notifyAuthor(post, member, author);
        return new ThanksResultDto(post.getThanksCount(), true);
    }

    private void notifyAuthor(Post post, ForumUser member, ForumUser author) {
        ForumThread thread = post.getThread();
        notificationService.notifyOnce(author, member, NotificationType.THANK, thread.getId(), post.getId(),
                thread.getTitle(), Notice.of("{0} te ha dado las gracias por tu mensaje en «{1}».",
                        member.getUsername(), thread.getTitle()));
    }
}
