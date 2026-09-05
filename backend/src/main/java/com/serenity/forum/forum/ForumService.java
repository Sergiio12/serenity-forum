package com.serenity.forum.forum;

import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.FormatUtils;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.moderation.ModAction;
import com.serenity.forum.moderation.ModerationService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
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
    private final UserRepository userRepository;
    private final ModerationService moderationService;

    public ForumService(CategoryRepository categoryRepository, ForumThreadRepository threadRepository,
            UserRepository userRepository, ModerationService moderationService) {
        this.categoryRepository = categoryRepository;
        this.threadRepository = threadRepository;
        this.userRepository = userRepository;
        this.moderationService = moderationService;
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
     * Creates a top level category group. Administrator only.
     */
    @Transactional
    public CategoryGroupDto createCategory(String adminUsername, CreateCategoryRequest request) {
        requireAdmin(adminUsername);
        Category category = new Category();
        category.setName(request.name());
        category.setDescription(request.description());
        category.setSlug(uniqueSlug(request.slug(), request.name()));
        category.setPosition(categoryRepository.findAllByParentIsNullOrderByPositionAsc().size());
        categoryRepository.save(category);
        moderationService.log(adminUsername, ModAction.CREATE_CATEGORY, "CATEGORIA", category.getName(), null);
        return toGroup(category, totalsByCategory());
    }

    /**
     * Creates a child board inside a category group. Administrator only.
     */
    @Transactional
    public CategoryDto createForum(String parentSlug, String adminUsername, CreateCategoryRequest request) {
        requireAdmin(adminUsername);
        Category parent = requireCategory(parentSlug);
        Category forum = new Category();
        forum.setName(request.name());
        forum.setDescription(request.description());
        forum.setSlug(uniqueSlug(request.slug(), request.name()));
        forum.setParent(parent);
        forum.setPosition(categoryRepository.findAllByParentOrderByPositionAsc(parent).size());
        categoryRepository.save(forum);
        moderationService.log(adminUsername, ModAction.CREATE_FORUM, "FORO", forum.getName(),
                "en " + parent.getName());
        return toBoard(forum, totalsByCategory());
    }

    /**
     * Updates the name or description of any board. Administrator only.
     */
    @Transactional
    public CategoryDto updateCategory(String slug, String adminUsername, UpdateCategoryRequest request) {
        requireAdmin(adminUsername);
        Category category = requireCategory(slug);
        if (request.name() != null && !request.name().isBlank()) {
            category.setName(request.name());
        }
        category.setDescription(request.description());
        categoryRepository.save(category);
        moderationService.log(adminUsername, ModAction.UPDATE_FORUM, "FORO", category.getName(), null);
        return toBoard(category, totalsByCategory());
    }

    /**
     * Loads a board entity by slug or fails with a 404.
     */
    @Transactional(readOnly = true)
    public Category requireCategory(String slug) {
        return categoryRepository.findBySlug(slug)
                .orElseThrow(() -> new NotFoundException("Foro", slug));
    }

    private void requireAdmin(String username) {
        ForumUser admin = userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        if (!admin.isAdmin()) {
            throw new ForbiddenException("Solo un administrador puede gestionar la estructura del foro.");
        }
    }

    private String uniqueSlug(String requestedSlug, String name) {
        String candidate = requestedSlug == null || requestedSlug.isBlank()
                ? FormatUtils.toSlug(name)
                : FormatUtils.toSlug(requestedSlug);
        while (categoryRepository.existsBySlug(candidate)) {
            candidate = candidate + "-2";
        }
        return candidate;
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
        return threadRepository.findFirstByCategoryIdAndDeletedFalseOrderByLastPostAtDesc(board.getId())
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
