package com.serenity.forum.post;

import com.serenity.forum.ignore.IgnoreService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.SettingsService;
import com.serenity.forum.user.UserMapper;
import com.serenity.forum.user.UserSettings;
import org.springframework.data.domain.Page;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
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
    private final PostThanksRepository thanks;
    private final UserMapper userMapper;
    private final SettingsService settingsService;
    private final IgnoreService ignoreService;

    public PostDtoAssembler(PostReactionRepository reactions, PostReactionService reactionService,
            PostThanksRepository thanks, UserMapper userMapper, SettingsService settingsService,
            IgnoreService ignoreService) {
        this.reactions = reactions;
        this.reactionService = reactionService;
        this.thanks = thanks;
        this.userMapper = userMapper;
        this.settingsService = settingsService;
        this.ignoreService = ignoreService;
    }

    /**
     * Builds the DTO of one message, loading its reactions on the fly.
     */
    @Transactional(readOnly = true)
    public PostDto toDto(Post post, ForumUser viewer) {
        List<PostReaction> grouped = reactions.findByPostIdIn(List.of(post.getId()));
        return toDto(post, viewer, grouped, thankedIdsOf(List.of(post.getId()), viewer), ignoredIdsOf(viewer),
                settingsService.readAll(List.of(post.getAuthor())));
    }

    /**
     * @param authorSettings the settings of the authors of the page, keyed by
     *                       member id (absent when the member has none): the
     *                       card and the signature of every message read them,
     *                       and a page of messages loads them once
     */
    private PostDto toDto(Post post, ForumUser viewer, List<PostReaction> reactionsOnPost, Set<Long> thanked,
            Set<Long> ignored, Map<Long, UserSettings> authorSettings) {
        ReactionResultDto summary = reactionService.summarize(post, reactionsOnPost, viewer);
        ForumUser author = post.getAuthor();
        UserSettings settings = authorSettings.get(author.getId());
        boolean ignoredByViewer = viewer != null && ignored.contains(author.getId());
        boolean thankedByMe = viewer != null && thanked.contains(post.getId());
        return new PostDto(post.getId(), post.getPublicKey(), post.getContent(), post.getCreatedAt(),
                userMapper.toCard(author, settings), SettingsService.signatureOf(author, settings),
                summary.reactionScore(), summary.myReaction(), summary.reactions(), post.getThanksCount(),
                thankedByMe, post.isPinned(), post.getEditCount(), post.getEditReason(), ignoredByViewer,
                post.isSensitiveContent(), post.isQuarantined(), false);
    }

    /**
     * Maps a whole page of messages with batched reactions and ignores.
     */
    @Transactional(readOnly = true)
    public Page<PostDto> toPage(Page<Post> posts, ForumUser viewer) {
        List<Long> ids = posts.map(Post::getId).getContent();
        Map<Long, List<PostReaction>> grouped = reactionService.groupByPost(ids);
        Set<Long> thanked = thankedIdsOf(ids, viewer);
        Set<Long> ignored = ignoredIdsOf(viewer);
        Map<Long, UserSettings> authorSettings = settingsService.readAll(posts.map(Post::getAuthor).getContent());
        return posts.map(post -> toDto(post, viewer, grouped.getOrDefault(post.getId(), List.of()), thanked, ignored,
                authorSettings));
    }

    private Set<Long> thankedIdsOf(Collection<Long> postIds, ForumUser viewer) {
        if (viewer == null || postIds.isEmpty()) {
            return Set.of();
        }
        return thanks.findByPostIdInAndUserId(postIds, viewer.getId()).stream()
                .map(thank -> thank.getPost().getId())
                .collect(java.util.stream.Collectors.toSet());
    }

    private Set<Long> ignoredIdsOf(ForumUser viewer) {
        return viewer == null ? Set.of() : ignoreService.ignoredIdsOf(viewer.getId());
    }
}
