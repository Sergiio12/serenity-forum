package com.serenity.forum.post;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.moderation.IsolationService;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.common.i18n.MessageKey;
import com.serenity.forum.notification.Notice;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.security.PostingRateGuard;
import com.serenity.forum.trophy.TrophyService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * XenForo style reactions: one reaction per member and message, switchable
 * between the six kinds, with a weighted reaction score for the author,
 * trophies and notifications. Replacing a like no longer touches other
 * members' reactions (the old bulk delete bug is gone).
 */
@Service
public class PostReactionService {

    private final PostingRateGuard flood;
    private final PostRepository postRepository;
    private final PostReactionRepository reactionRepository;
    private final UserRepository userRepository;
    private final TrophyService trophyService;
    private final NotificationService notificationService;
    private final IsolationService isolationService;

    public PostReactionService(PostRepository postRepository, PostReactionRepository reactionRepository,
            UserRepository userRepository, TrophyService trophyService, NotificationService notificationService,
            IsolationService isolationService, PostingRateGuard flood) {
        this.flood = flood;
        this.postRepository = postRepository;
        this.reactionRepository = reactionRepository;
        this.userRepository = userRepository;
        this.trophyService = trophyService;
        this.notificationService = notificationService;
        this.isolationService = isolationService;
    }

    /**
     * Toggles, switches or sets the caller's reaction on a message.
     */
    @Transactional
    public ReactionResultDto react(Long postId, String username, ReactionType type) {
        // The message row first and the author row second, both locked until
        // the commit: like_count and likes_received are read-modify-write
        // counters, and simultaneous reactions must queue rather than each
        // write back the value it read (S-71). The order (content, then
        // member) is the one every counter write follows.
        Post post = postRepository.findByIdForUpdate(postId)
                .orElseThrow(() -> new NotFoundException("Mensaje", postId));
        ForumUser author = userRepository.findByIdForUpdate(post.getAuthor().getId())
                .orElseThrow(() -> new NotFoundException("Mensaje", postId));
        ForumUser member = userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        if (type == null) {
            throw new BadRequestException("Reacción desconocida.");
        }
        flood.checkSocial(username);
        PostVisibility.require(post, member);
        if (author.getId().equals(member.getId())) {
            throw new ForbiddenException("No puedes reaccionar a tu propio mensaje.");
        }
        if (isolationService.blocks(member, author)) {
            throw new ForbiddenException("Estás aislado: no puedes interactuar con {0}.", author.getUsername());
        }

        var existing = reactionRepository.findByPostIdAndUserId(postId, member.getId());
        if (existing.isPresent()) {
            PostReaction reaction = existing.get();
            if (reaction.getType() == type) {
                reactionRepository.deleteByPostIdAndUserId(postId, member.getId());
                adjustScore(author, -type.getScore());
                post.setLikeCount(Math.max(0, post.getLikeCount() - 1));
                return summaryFor(post, member);
            }
            adjustScore(author, type.getScore() - reaction.getType().getScore());
            reaction.setType(type);
            reactionRepository.save(reaction);
        } else {
            reactionRepository.save(new PostReaction(post, member, type, Instant.now()));
            adjustScore(author, type.getScore());
            post.setLikeCount(post.getLikeCount() + 1);
            notifyAuthor(post, member, author, type);
        }
        trophyService.awardNewTrophies(author);
        return summaryFor(post, member);
    }

    /**
     * Builds the reaction summary of a message for the logged-in viewer.
     */
    @Transactional(readOnly = true)
    public ReactionResultDto summary(Long postId, String viewerUsername) {
        Post post = postRepository.findWithRelationsById(postId)
                .orElseThrow(() -> new NotFoundException("Mensaje", postId));
        ForumUser viewer = viewerUsername == null ? null
                : userRepository.findByUsername(viewerUsername).orElse(null);
        return summaryFor(post, viewer);
    }

    /**
     * Groups the reactions of a set of messages for page rendering.
     */
    Map<Long, List<PostReaction>> groupByPost(Collection<Long> postIds) {
        if (postIds.isEmpty()) {
            return Map.of();
        }
        Map<Long, List<PostReaction>> grouped = new LinkedHashMap<>();
        for (PostReaction reaction : reactionRepository.findByPostIdIn(postIds)) {
            grouped.computeIfAbsent(reaction.getPost().getId(), key -> new ArrayList<>()).add(reaction);
        }
        return grouped;
    }

    /**
     * Renders the summary of one message given its preloaded reactions.
     */
    ReactionResultDto summarize(Post post, List<PostReaction> reactions, ForumUser viewer) {
        Map<ReactionType, Long> counts = new LinkedHashMap<>();
        for (ReactionType type : ReactionType.values()) {
            counts.put(type, 0L);
        }
        int score = 0;
        String myReaction = null;
        for (PostReaction reaction : reactions) {
            counts.merge(reaction.getType(), 1L, Long::sum);
            score += reaction.getType().getScore();
            if (viewer != null && reaction.getUser().getId().equals(viewer.getId())) {
                myReaction = reaction.getType().name();
            }
        }
        List<ReactionCountDto> buckets = new ArrayList<>();
        for (Map.Entry<ReactionType, Long> entry : counts.entrySet()) {
            if (entry.getValue() > 0) {
                buckets.add(new ReactionCountDto(entry.getKey().name(), entry.getValue()));
            }
        }
        return new ReactionResultDto(score, myReaction, buckets);
    }

    private ReactionResultDto summaryFor(Post post, ForumUser viewer) {
        return summarize(post, reactionRepository.findByPostIdIn(List.of(post.getId())), viewer);
    }

    private void adjustScore(ForumUser author, int delta) {
        author.setLikesReceived(Math.max(0, author.getLikesReceived() + delta));
    }

    private void notifyAuthor(Post post, ForumUser reactor, ForumUser author, ReactionType type) {
        ForumThread thread = post.getThread();
        notificationService.notifyOnce(author, reactor, NotificationType.LIKE, thread.getId(), post.getId(),
                thread.getTitle(), Notice.of("{0} reaccionó con «{1}» a tu mensaje en «{2}».",
                        reactor.getUsername(), labelOf(type), thread.getTitle()));
    }

    /** The reaction name as a dictionary key; the switch keeps the list in step with the enum. */
    private static MessageKey labelOf(ReactionType type) {
        return switch (type) {
            case LIKE -> MessageKey.of("Me gusta");
            case LOVE -> MessageKey.of("Me encanta");
            case HAHA -> MessageKey.of("Jaja");
            case WOW -> MessageKey.of("Guau");
            case SAD -> MessageKey.of("Triste");
            case ANGRY -> MessageKey.of("Enfadado");
        };
    }
}
