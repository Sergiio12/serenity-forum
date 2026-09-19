package com.serenity.forum.post;

import com.serenity.forum.ignore.IgnoreService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserMapper;
import org.springframework.data.domain.Page;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Builds the public representation of messages: reaction summary, edit trail
 * and the ignored flag of the viewer. Keeping the mapping here leaves the
 * post use cases free of presentation concerns.
 */
@Component
public class PostDtoAssembler {

    private final PostReactionRepository reactions;
    private final PostReactionService reactionService;
    private final UserMapper userMapper;
    private final IgnoreService ignoreService;

    public PostDtoAssembler(PostReactionRepository reactions, PostReactionService reactionService,
            UserMapper userMapper, IgnoreService ignoreService) {
        this.reactions = reactions;
        this.reactionService = reactionService;
        this.userMapper = userMapper;
        this.ignoreService = ignoreService;
    }

    /**
     * Builds the DTO of one message, loading its reactions on the fly.
     */
    @Transactional(readOnly = true)
    public PostDto toDto(Post post, ForumUser viewer) {
        List<PostReaction> grouped = reactions.findByPostIdIn(List.of(post.getId()));
        return toDto(post, viewer, grouped, ignoredIdsOf(viewer));
    }

    private PostDto toDto(Post post, ForumUser viewer, List<PostReaction> reactionsOnPost, Set<Long> ignored) {
        ReactionResultDto summary = reactionService.summarize(post, reactionsOnPost, viewer);
        boolean ignoredByViewer = viewer != null && ignored.contains(post.getAuthor().getId());
        return new PostDto(post.getId(), post.getPublicKey(), post.getContent(), post.getCreatedAt(),
                userMapper.toCard(post.getAuthor()), userMapper.signatureOf(post.getAuthor()),
                summary.reactionScore(), summary.myReaction(), summary.reactions(), post.isPinned(),
                post.getEditCount(), post.getEditReason(), ignoredByViewer,
                post.isSensitiveContent(), post.isQuarantined());
    }

    /**
     * Maps a whole page of messages with batched reactions and ignores.
     */
    @Transactional(readOnly = true)
    public Page<PostDto> toPage(Page<Post> posts, ForumUser viewer) {
        List<Long> ids = posts.map(Post::getId).getContent();
        Map<Long, List<PostReaction>> grouped = reactionService.groupByPost(ids);
        Set<Long> ignored = ignoredIdsOf(viewer);
        return posts.map(post -> toDto(post, viewer, grouped.getOrDefault(post.getId(), List.of()), ignored));
    }

    private Set<Long> ignoredIdsOf(ForumUser viewer) {
        return viewer == null ? Set.of() : ignoreService.ignoredIdsOf(viewer.getId());
    }
}
