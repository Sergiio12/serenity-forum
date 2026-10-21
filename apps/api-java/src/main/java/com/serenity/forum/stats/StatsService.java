package com.serenity.forum.stats;

import com.serenity.forum.post.PostRepository;
import com.serenity.forum.thread.ForumThreadRepository;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Site-wide counters for the sidebar widget.
 */
@Service
public class StatsService {

    private final UserRepository userRepository;
    private final ForumThreadRepository threadRepository;
    private final PostRepository postRepository;

    public StatsService(UserRepository userRepository, ForumThreadRepository threadRepository,
            PostRepository postRepository) {
        this.userRepository = userRepository;
        this.threadRepository = threadRepository;
        this.postRepository = postRepository;
    }

    /**
     * Gathers the global totals of the community.
     */
    @Transactional(readOnly = true)
    public SiteStatsDto siteTotals() {
        String latest = userRepository.findLatestMembers(PageRequest.of(0, 1)).stream()
                .map(ForumUser::getUsername).findFirst().orElse(null);
        return new SiteStatsDto(userRepository.countMembers(),
                threadRepository.countByDeletedFalseAndAwaitingReviewFalse(),
                postRepository.countByThreadNotDeleted(), latest);
    }
}
