package com.serenity.forum.forum;

import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.thread.ForumThreadRepository;
import com.serenity.forum.thread.ForumThreadRepository.CategoryTotals;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Builds the board tree of the forum index, with counters and latest-message previews.
 */
@Service
public class ForumService {

    private final CategoryRepository categoryRepository;
    private final ForumThreadRepository threadRepository;

    public ForumService(CategoryRepository categoryRepository, ForumThreadRepository threadRepository) {
        this.categoryRepository = categoryRepository;
        this.threadRepository = threadRepository;
    }

    /**
     * Returns every group board together with its child boards, ready for the index page.
     */
    @Transactional(readOnly = true)
    public List<CategoryGroupDto> getCategoryTree() {
        Map<Long, CategoryTotals> totals = totalsByCategory();
        return categoryRepository.findAllByParentIsNullOrderByPositionAsc().stream()
                .map(group -> toGroup(group, totals))
                .toList();
    }

    /**
     * Returns a board with its counters, or its child boards when it is a group header.
     */
    @Transactional(readOnly = true)
    public CategoryGroupDto getCategoryDetail(String slug) {
        Category category = requireCategory(slug);
        Map<Long, CategoryTotals> totals = totalsByCategory();
        if (category.getParent() == null) {
            return toGroup(category, totals);
        }
        CategoryDto board = toBoard(category, totals);
        return new CategoryGroupDto(board.slug(), board.name(), board.description(), List.of(board));
    }

    /**
     * Loads a board entity by slug or fails with a 404.
     */
    @Transactional(readOnly = true)
    public Category requireCategory(String slug) {
        return categoryRepository.findBySlug(slug)
                .orElseThrow(() -> new NotFoundException("Foro", slug));
    }

    private CategoryGroupDto toGroup(Category group, Map<Long, CategoryTotals> totals) {
        List<CategoryDto> boards = categoryRepository.findAllByParentOrderByPositionAsc(group).stream()
                .map(board -> toBoard(board, totals))
                .toList();
        return new CategoryGroupDto(group.getSlug(), group.getName(), group.getDescription(), boards);
    }

    private CategoryDto toBoard(Category board, Map<Long, CategoryTotals> totals) {
        CategoryTotals boardTotals = totals.get(board.getId());
        long threads = boardTotals == null ? 0 : boardTotals.getThreadCount();
        long messages = boardTotals == null ? 0 : boardTotals.getMessageCount();
        return new CategoryDto(board.getSlug(), board.getName(), board.getDescription(), threads, messages,
                latestPostOf(board));
    }

    private LatestPostDto latestPostOf(Category board) {
        return threadRepository.findFirstByCategoryIdOrderByLastPostAtDesc(board.getId())
                .map(this::toLatestPost)
                .orElse(null);
    }

    private LatestPostDto toLatestPost(ForumThread thread) {
        return new LatestPostDto(thread.getId(), thread.getTitle(), thread.getAuthor().getUsername(),
                thread.getLastPostAt());
    }

    private Map<Long, CategoryTotals> totalsByCategory() {
        return threadRepository.totalsPerCategory().stream()
                .collect(Collectors.toMap(CategoryTotals::getCategoryId, Function.identity()));
    }
}
