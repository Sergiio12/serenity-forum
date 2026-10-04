package com.serenity.forum.user;

import com.serenity.forum.category.Category;
import com.serenity.forum.category.CategoryRepository;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.post.PostReactionRepository;
import com.serenity.forum.post.PostRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Builds the public monthly recognition list without adding a counter column
 * that would need a reset job. The source remains the visible post and
 * reaction history, so late moderation changes are reflected automatically.
 */
@Service
public class MemberHighlightsService {

    private static final int MAX_RESULTS = 12;
    private static final int CANDIDATE_LIMIT = MAX_RESULTS * 4;
    private static final long POST_WEIGHT = 3L;

    private final PostRepository posts;
    private final PostReactionRepository reactions;
    private final UserRepository users;
    private final UserMapper userMapper;
    private final CategoryRepository categories;

    public MemberHighlightsService(PostRepository posts, PostReactionRepository reactions, UserRepository users,
            UserMapper userMapper, CategoryRepository categories) {
        this.posts = posts;
        this.reactions = reactions;
        this.users = users;
        this.userMapper = userMapper;
        this.categories = categories;
    }

    /**
     * Returns the most helpful members of the current UTC month. A zero or
     * negative requested limit still produces a small useful response, while a
     * very large public request can never turn into an unbounded aggregation.
     */
    @Transactional(readOnly = true)
    public List<MonthlyHighlightDto> current(int requestedLimit) {
        return current(requestedLimit, null);
    }

    /**
     * Same ranking restricted to one child forum. Group headers are rejected:
     * they are navigation nodes, not places where threads are published.
     */
    @Transactional(readOnly = true)
    public List<MonthlyHighlightDto> current(int requestedLimit, String rawCategory) {
        int limit = Math.max(1, Math.min(MAX_RESULTS, requestedLimit));
        String category = resolveCategory(rawCategory);
        YearMonth month = YearMonth.now(ZoneOffset.UTC);
        Instant from = month.atDay(1).atStartOfDay(ZoneOffset.UTC).toInstant();
        Instant until = month.plusMonths(1).atDay(1).atStartOfDay(ZoneOffset.UTC).toInstant();

        Map<Long, Activity> activity = new HashMap<>();
        if (category == null) {
            posts.findMonthlyAuthorActivity(from, until, PageRequest.of(0, CANDIDATE_LIMIT))
                    .forEach(row -> postsOf(activity, row));
            reactions.findMonthlyReceivedActivity(from, until, PageRequest.of(0, CANDIDATE_LIMIT))
                    .forEach(row -> reactionsOf(activity, row));
        } else {
            posts.findMonthlyAuthorActivityInCategory(from, until, category, PageRequest.of(0, CANDIDATE_LIMIT))
                    .forEach(row -> postsOf(activity, row));
            reactions.findMonthlyReceivedActivityInCategory(from, until, category,
                    PageRequest.of(0, CANDIDATE_LIMIT)).forEach(row -> reactionsOf(activity, row));
        }

        if (activity.isEmpty()) {
            return List.of();
        }

        List<ForumUser> members = new ArrayList<>();
        users.findAllById(activity.keySet()).forEach(members::add);
        Map<Long, MemberCardDto> cards = userMapper.toCards(members);
        return members.stream()
                .map(member -> highlight(member, cards.get(member.getId()), activity.get(member.getId()), month))
                .filter(java.util.Objects::nonNull)
                .sorted(Comparator.comparingLong(MonthlyHighlightDto::score).reversed()
                        .thenComparing(Comparator.comparingLong(MonthlyHighlightDto::posts).reversed())
                        .thenComparing(Comparator.comparingLong(MonthlyHighlightDto::reactions).reversed())
                        .thenComparing(entry -> entry.member().username(), String.CASE_INSENSITIVE_ORDER))
                .limit(limit)
                .toList();
    }

    private String resolveCategory(String rawCategory) {
        if (rawCategory == null || rawCategory.isBlank()) {
            return null;
        }
        String slug = rawCategory.trim();
        Category category = categories.findBySlug(slug)
                .orElseThrow(() -> new NotFoundException("Foro", slug));
        if (category.getParent() == null) {
            throw new BadRequestException("Los destacados necesitan un foro hijo, no un grupo.");
        }
        return slug;
    }

    private static void postsOf(Map<Long, Activity> activity, Object[] row) {
        Long memberId = ((Number) row[0]).longValue();
        Activity current = activity.computeIfAbsent(memberId, ignored -> new Activity());
        current.posts = ((Number) row[1]).longValue();
    }

    private static void reactionsOf(Map<Long, Activity> activity, Object[] row) {
        Long memberId = ((Number) row[0]).longValue();
        Activity current = activity.computeIfAbsent(memberId, ignored -> new Activity());
        current.reactions = ((Number) row[1]).longValue();
    }

    private static MonthlyHighlightDto highlight(ForumUser member, MemberCardDto card, Activity activity,
            YearMonth month) {
        if (card == null || activity == null) {
            return null;
        }
        long score = activity.posts * POST_WEIGHT + activity.reactions;
        return new MonthlyHighlightDto(month.toString(), card, activity.posts, activity.reactions, score);
    }

    /** Mutable accumulator kept local to one read transaction. */
    private static final class Activity {
        private long posts;
        private long reactions;
    }
}
