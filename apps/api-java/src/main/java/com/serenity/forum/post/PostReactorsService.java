package com.serenity.forum.post;

import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.MemberCardDto;
import com.serenity.forum.user.UserRepository;
import com.serenity.forum.user.UserService;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

/**
 * Lists the members behind the reaction counters of a message.
 */
@Service
public class PostReactorsService {

    /** Latest reactions listed per message; the counter still tells the total. */
    static final int MAX_LISTED = 200;

    private final PostRepository posts;
    private final PostReactionRepository reactions;
    private final UserRepository users;
    private final UserService userService;

    public PostReactorsService(PostRepository posts, PostReactionRepository reactions, UserRepository users,
            UserService userService) {
        this.posts = posts;
        this.reactions = reactions;
        this.users = users;
        this.userService = userService;
    }

    /**
     * Who reacted to a message, grouped by kind, as the viewer may see the
     * message (same 404 as the thread page otherwise).
     */
    @Transactional(readOnly = true)
    public ReactorsDto reactors(Long postId, String viewerUsername) {
        Post post = posts.findWithRelationsById(postId)
                .orElseThrow(() -> new NotFoundException("Mensaje", postId));
        ForumUser viewer = viewerUsername == null ? null : users.findByUsername(viewerUsername).orElse(null);
        PostVisibility.require(post, viewer);

        List<PostReaction> latest = reactions.findLatestByPostId(postId, PageRequest.of(0, MAX_LISTED));
        Map<Long, MemberCardDto> cards = userService.toCards(latest.stream().map(PostReaction::getUser).toList());
        Map<ReactionType, List<ReactorsDto.Reactor>> byKind = new EnumMap<>(ReactionType.class);
        for (PostReaction reaction : latest) {
            MemberCardDto card = cards.get(reaction.getUser().getId());
            if (card != null) {
                byKind.computeIfAbsent(reaction.getType(), kind -> new ArrayList<>())
                        .add(new ReactorsDto.Reactor(card, reaction.getCreatedAt()));
            }
        }
        List<ReactorsDto.Group> groups = new ArrayList<>();
        for (ReactionType kind : ReactionType.values()) {
            List<ReactorsDto.Reactor> members = byKind.get(kind);
            if (members != null) {
                groups.add(new ReactorsDto.Group(kind.name(), kind.getDisplayName(), members.size(), members));
            }
        }
        return new ReactorsDto(reactions.countByPostId(postId), groups);
    }
}
