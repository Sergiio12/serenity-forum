package com.serenity.forum.category;

import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.FormatUtils;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.moderation.ModAction;
import com.serenity.forum.moderation.ModerationService;
import com.serenity.forum.post.LatestPostFinder;
import com.serenity.forum.post.Post;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.thread.ForumThreadRepository;
import com.serenity.forum.thread.ForumThreadRepository.CategoryTotals;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Builds the board tree of the forum index, with counters and latest-message previews.
 */
@Service
public class CategoryService {

    private final CategoryRepository categoryRepository;
    private final ForumThreadRepository threadRepository;
    private final UserRepository userRepository;
    private final ModerationService moderationService;
    private final ForumVisitRepository visitRepository;
    private final LatestPostFinder latestPosts;

    public CategoryService(CategoryRepository categoryRepository, ForumThreadRepository threadRepository,
            UserRepository userRepository, ModerationService moderationService,
            ForumVisitRepository visitRepository, LatestPostFinder latestPosts) {
        this.categoryRepository = categoryRepository;
        this.latestPosts = latestPosts;
        this.threadRepository = threadRepository;
        this.userRepository = userRepository;
        this.moderationService = moderationService;
        this.visitRepository = visitRepository;
    }

    /**
     * Returns every group board together with its child boards, ready for the index page.
     */
    @Transactional(readOnly = true)
    public List<CategoryGroupDto> getCategoryTree() {
        return getCategoryTree(null);
    }

    /**
     * The category tree with the unread state of each node for the viewer
     * (null viewer, guests, always reads every node as read).
     */
    @Transactional(readOnly = true)
    public List<CategoryGroupDto> getCategoryTree(String viewerUsername) {
        Map<Long, CategoryTotals> totals = totalsByCategory();
        Map<String, Instant> visits = visitsOf(viewerUsername);
        boolean guest = viewerUsername == null;
        return categoryRepository.findAllByParentIsNullOrderByPositionAsc().stream()
                .map(group -> toGroup(group, totals, visits, guest))
                .toList();
    }

    /**
     * Marks the node as read up to now for the member (XenForo read marker).
     */
    @Transactional
    public void visit(String slug, String viewerUsername) {
        if (viewerUsername == null) {
            return;
        }
        ForumUser viewer = userRepository.findByUsername(viewerUsername).orElse(null);
        if (viewer == null) {
            return;
        }
        Category category = categoryRepository.findBySlug(slug).orElse(null);
        if (category == null) {
            return;
        }
        ForumVisit visit = visitRepository.findByUserIdAndCategorySlug(viewer.getId(), slug)
                .orElseGet(() -> new ForumVisit(viewer.getId(), slug, Instant.now()));
        visit.setVisitedAt(Instant.now());
        visitRepository.save(visit);
    }

    /**
     * Marks a whole node (the board and every child of it) as read up to
     * now for the member: the classic "mark forums read" of XenForo.
     */
    @Transactional
    public void markRead(String slug, String viewerUsername) {
        if (viewerUsername == null) {
            return;
        }
        ForumUser viewer = userRepository.findByUsername(viewerUsername).orElse(null);
        if (viewer == null) {
            return;
        }
        Category category = categoryRepository.findBySlug(slug).orElse(null);
        if (category == null) {
            return;
        }
        visit(slug, viewerUsername);
        for (Category child : categoryRepository.findAllByParentOrderByPositionAsc(category)) {
            visit(child.getSlug(), viewerUsername);
        }
    }

    /**
     * Marks EVERY board as read up to now for the member, in a single call:
     * the global "mark all forums read" of the index, one transaction instead
     * of one HTTP request per group. Returns how many boards were (re)marked;
     * guests get zero, same no-op policy as the per-node marker.
     */
    @Transactional
    public int markAllRead(String viewerUsername) {
        if (viewerUsername == null) {
            return 0;
        }
        ForumUser viewer = userRepository.findByUsername(viewerUsername).orElse(null);
        if (viewer == null) {
            return 0;
        }
        Instant now = Instant.now();
        List<Category> boards = categoryRepository.findAll().stream()
                .filter(candidate -> candidate.getParent() != null)
                .toList();
        for (Category board : boards) {
            ForumVisit visit = visitRepository.findByUserIdAndCategorySlug(viewer.getId(), board.getSlug())
                    .orElseGet(() -> new ForumVisit(viewer.getId(), board.getSlug(), now));
            visit.setVisitedAt(now);
            visitRepository.save(visit);
        }
        return boards.size();
    }

    /**
     * Returns a board with its counters, or its child boards when it is a group header.
     */
    @Transactional(readOnly = true)
    public CategoryGroupDto getCategoryDetail(String slug, String viewerUsername) {
        Category category = requireCategory(slug);
        Map<Long, CategoryTotals> totals = totalsByCategory();
        Map<String, Instant> visits = visitsOf(viewerUsername);
        boolean guest = viewerUsername == null;
        if (category.getParent() == null) {
            return toGroup(category, totals, visits, guest);
        }
        CategoryDto board = toBoard(category, totals, visits, guest);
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
        return toGroup(category, totalsByCategory(), Map.of(), true);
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
        return toBoard(forum, totalsByCategory(), Map.of(), true);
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
        return toBoard(category, totalsByCategory(), Map.of(), true);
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

    private CategoryGroupDto toGroup(Category group, Map<Long, CategoryTotals> totals, Map<String, Instant> visits,
            boolean guest) {
        List<CategoryDto> boards = categoryRepository.findAllByParentOrderByPositionAsc(group).stream()
                .map(board -> toBoard(board, totals, visits, guest))
                .toList();
        return new CategoryGroupDto(group.getSlug(), group.getName(), group.getDescription(), boards);
    }

    private CategoryDto toBoard(Category board, Map<Long, CategoryTotals> totals, Map<String, Instant> visits,
            boolean guest) {
        CategoryTotals boardTotals = totals.get(board.getId());
        long threads = boardTotals == null ? 0 : boardTotals.getThreadCount();
        long messages = boardTotals == null ? 0 : boardTotals.getMessageCount();
        LatestPostDto latest = latestPostOf(board);
        Instant lastVisit = visits.get(board.getSlug());
        return new CategoryDto(board.getSlug(), board.getName(), board.getDescription(), threads, messages,
                latest, isUnread(latest, lastVisit, guest), newThreadsOf(board, threads, latest, lastVisit, guest));
    }

    /**
     * Threads of the board the member has not seen yet: newer than their last
     * visit, or all of them when they never opened the board. Guests get no
     * signal, same rule as the unread marker.
     */
    private long newThreadsOf(Category board, long total, LatestPostDto latest, Instant lastVisit, boolean guest) {
        if (guest || latest == null) {
            return 0;
        }
        if (lastVisit == null) {
            return total;
        }
        return threadRepository.countByCategoryIdAndDeletedFalseAndAwaitingReviewFalseAndLastPostAtAfter(
                board.getId(), lastVisit);
    }

    /**
     * A node is unread for a member when it has content newer than their last
     * visit, or when it has content and no visit yet. Guests never see the
     * marker: it is a member signal.
     */
    private boolean isUnread(LatestPostDto latest, Instant lastVisit, boolean guest) {
        if (latest == null || guest) {
            return false;
        }
        return lastVisit == null || latest.at().isAfter(lastVisit);
    }

    private Map<String, Instant> visitsOf(String viewerUsername) {
        if (viewerUsername == null) {
            return Map.of();
        }
        return userRepository.findByUsername(viewerUsername)
                .map(viewer -> visitRepository.findByUserId(viewer.getId()).stream()
                        .collect(Collectors.toMap(ForumVisit::getCategorySlug, ForumVisit::getVisitedAt)))
                .orElse(Map.of());
    }

    private LatestPostDto latestPostOf(Category board) {
        return threadRepository
                .findFirstByCategoryIdAndDeletedFalseAndAwaitingReviewFalseOrderByLastPostAtDesc(board.getId())
                .map(this::toLatestPost)
                .orElse(null);
    }

    /**
     * The preview names the newest message the community can read, not the
     * opener of the thread: a board whose last word came from a reply used to
     * credit it to whoever opened the thread. When nothing of the thread is
     * visible yet (an opening held in quarantine) it names the thread itself.
     */
    private LatestPostDto toLatestPost(ForumThread thread) {
        Post latest = latestPosts.latestVisibleOf(thread).orElse(null);
        if (latest == null) {
            return new LatestPostDto(thread.getId(), thread.getPublicKey(), thread.getTitle(), null, null,
                    thread.getAuthor().getUsername(), thread.getLastPostAt());
        }
        return new LatestPostDto(thread.getId(), thread.getPublicKey(), thread.getTitle(), latest.getId(),
                latest.getPublicKey(), latest.getAuthor().getUsername(), thread.getLastPostAt());
    }

    private Map<Long, CategoryTotals> totalsByCategory() {
        return threadRepository.totalsPerCategory().stream()
                .collect(Collectors.toMap(CategoryTotals::getCategoryId, Function.identity()));
    }
}
