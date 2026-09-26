package com.serenity.forum.search;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.post.Post;
import com.serenity.forum.post.PostDto;
import com.serenity.forum.post.PostRepository;
import com.serenity.forum.post.PostService;
import com.serenity.forum.tag.ThreadTagRepository;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.thread.ForumThreadRepository;
import com.serenity.forum.thread.ThreadListItemDto;
import com.serenity.forum.thread.ThreadService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.MemberCardDto;
import com.serenity.forum.user.UserMapper;
import com.serenity.forum.user.UserRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Keyword search across threads, messages and members.
 */
@Service
public class SearchService {

    private static final int MAX_RESULTS = 10;
    private static final int MIN_QUERY_LENGTH = 2;

    private final ForumThreadRepository threadRepository;
    private final ThreadTagRepository threadTagRepository;
    private final PostRepository postRepository;
    private final UserRepository userRepository;
    private final ThreadService threadService;
    private final PostService postService;
    private final UserMapper userMapper;

    public SearchService(ForumThreadRepository threadRepository,
            ThreadTagRepository threadTagRepository,
            PostRepository postRepository, UserRepository userRepository, ThreadService threadService,
            PostService postService, UserMapper userMapper) {
        this.threadRepository = threadRepository;
        this.threadTagRepository = threadTagRepository;
        this.postRepository = postRepository;
        this.userRepository = userRepository;
        this.threadService = threadService;
        this.postService = postService;
        this.userMapper = userMapper;
    }

    /**
     * "Find all content" of one member, XenForo style: their discussions and
     * messages, newest first, plus the member card itself.
     */
    @Transactional(readOnly = true)
    public SearchResultsDto byAuthor(String rawUsername, String viewerUsername) {
        ForumUser author = userRepository.findByUsernameIgnoreCase(rawUsername.trim())
                // A deleted account is a tombstone: neither its card nor its
                // messages are searchable, as in every other public listing.
                .filter(found -> !found.isDeleted())
                .orElseThrow(() -> new NotFoundException("Miembro", rawUsername.trim()));
        PageResponse<ThreadListItemDto> threadPage;
        PageResponse<SearchResultsDto.PostWithThreadDto> postPage;
        PageResponse<MemberCardDto> memberPage;
        Page<ThreadListItemDto> threadItems = threadService.toListItems(threadRepository
                .findByAuthorIdAndDeletedFalseAndAwaitingReviewFalseOrderByLastPostAtDesc(author.getId(),
                        PageRequest.of(0, MAX_RESULTS, Sort.by(Sort.Direction.DESC, "lastPostAt"))));
        threadPage = new PageResponse<>(threadItems.getContent(), threadItems.getNumber(),
                threadItems.getSize(), threadItems.getTotalElements(), threadItems.getTotalPages());
        Page<SearchResultsDto.PostWithThreadDto> postItems = toPostResults(postRepository
                .findVisibleByAuthorId(author.getId(),
                        PageRequest.of(0, MAX_RESULTS, Sort.by(Sort.Direction.DESC, "createdAt"))), viewerUsername);
        postPage = new PageResponse<>(postItems.getContent(), postItems.getNumber(), postItems.getSize(),
                postItems.getTotalElements(), postItems.getTotalPages());
        memberPage = new PageResponse<>(java.util.List.of(userMapper.toCard(author)), 0, 1, 1, 0);
        return new SearchResultsDto(author.getUsername(), threadPage, postPage, memberPage);
    }

    /**
     * Keyword search scoped to the content of ONE member, the classic
     * "search this member's content for...": their matching discussions and
     * messages, newest first, plus the member card for context.
     */
    @Transactional(readOnly = true)
    public SearchResultsDto searchByAuthor(String rawQuery, String rawUsername, String viewerUsername) {
        String query = normalizeQuery(rawQuery);
        if (query.length() < MIN_QUERY_LENGTH) {
            throw new BadRequestException("La búsqueda necesita al menos " + MIN_QUERY_LENGTH + " caracteres.");
        }
        ForumUser author = userRepository.findByUsernameIgnoreCase(rawUsername.trim())
                .filter(found -> !found.isDeleted())
                .orElseThrow(() -> new NotFoundException("Miembro", rawUsername.trim()));
        String pattern = "%" + query.toLowerCase(Locale.ROOT) + "%";
        Page<ThreadListItemDto> threadItems = threadService.toListItems(threadRepository
                .searchByTitleAndAuthor(pattern, author.getId(),
                        PageRequest.of(0, MAX_RESULTS, Sort.by(Sort.Direction.DESC, "lastPostAt"))));
        PageResponse<ThreadListItemDto> threadPage = new PageResponse<>(threadItems.getContent(),
                threadItems.getNumber(), threadItems.getSize(), threadItems.getTotalElements(),
                threadItems.getTotalPages());
        Page<SearchResultsDto.PostWithThreadDto> postItems = toPostResults(postRepository
                .searchByContentAndAuthor(pattern, author.getId(),
                        PageRequest.of(0, MAX_RESULTS, Sort.by(Sort.Direction.DESC, "createdAt"))), viewerUsername);
        PageResponse<SearchResultsDto.PostWithThreadDto> postPage = new PageResponse<>(postItems.getContent(),
                postItems.getNumber(), postItems.getSize(), postItems.getTotalElements(),
                postItems.getTotalPages());
        PageResponse<MemberCardDto> memberPage = new PageResponse<>(
                java.util.List.of(userMapper.toCard(author)), 0, 1, 1, 0);
        return new SearchResultsDto(query, threadPage, postPage, memberPage);
    }

    /**
     * Live dropdown results: up to four visible threads and four members.
     * Silent empty result when the query is too short.
     */
    @Transactional(readOnly = true)
    public QuickResultsDto quick(String rawQuery) {
        String query = normalizeQuery(rawQuery);
        if (query.length() < MIN_QUERY_LENGTH) {
            return new QuickResultsDto(java.util.List.of(), java.util.List.of());
        }
        String pattern = "%" + query.toLowerCase(Locale.ROOT) + "%";
        java.util.List<QuickResultsDto.QuickThread> threads = mergedThreadMatches(pattern, 4)
                .stream()
                .map(thread -> new QuickResultsDto.QuickThread(thread.getId(), thread.getTitle(),
                        thread.getCategory().getSlug(), thread.getReplyCount()))
                .toList();
        java.util.List<QuickResultsDto.QuickMember> members = userRepository
                .findByUsernameContainingIgnoreCase(query, PageRequest.of(0, 4,
                        Sort.by(Sort.Direction.DESC, "postCount")))
                .stream()
                .map(user -> new QuickResultsDto.QuickMember(user.getUsername(), user.getRole().name(),
                        user.getTrophyPoints()))
                .toList();
        return new QuickResultsDto(threads, members);
    }

    /**
     * Runs a search over every content type. Returns up to ten results per
     * section; the messages come mapped for the viewer (own reaction, ignored
     * authors flagged).
     */
    @Transactional(readOnly = true)
    public SearchResultsDto search(String rawQuery, String viewerUsername) {
        return search(rawQuery, viewerUsername, SearchFilters.NONE);
    }

    /**
     * The same search narrowed by the advanced filters: one forum, a time
     * window, titles only, another ordering; the forum arrives already
     * resolved by the controller. Threads match by title, by tag or by the
     * name of their forum in one query, so the total is exact. A
     * titles-only search leaves the message and member sections empty; a
     * forum filter also skips the members, who belong to no forum.
     */
    @Transactional(readOnly = true)
    public SearchResultsDto search(String rawQuery, String viewerUsername, SearchFilters filters) {
        String query = normalizeQuery(rawQuery);
        if (query.length() < MIN_QUERY_LENGTH) {
            throw new BadRequestException("La búsqueda necesita al menos " + MIN_QUERY_LENGTH + " caracteres.");
        }
        String pattern = "%" + query.toLowerCase(Locale.ROOT) + "%";
        if (!filters.active()) {
            return new SearchResultsDto(query, searchThreads(pattern), searchPosts(pattern, viewerUsername),
                    searchMembers(query));
        }
        Long categoryId = filters.categoryId();
        Page<ForumThread> threads = threadRepository.findAll(
                SearchSpecifications.threads(pattern, categoryId, filters),
                PageRequest.of(0, MAX_RESULTS, SearchSpecifications.threadSort(filters.order())));
        Page<ThreadListItemDto> threadItems = threadService.toListItems(threads);
        PageResponse<ThreadListItemDto> threadPage = new PageResponse<>(threadItems.getContent(),
                threadItems.getNumber(), threadItems.getSize(), threadItems.getTotalElements(),
                threadItems.getTotalPages());
        PageResponse<SearchResultsDto.PostWithThreadDto> postPage = emptyPage();
        if (!filters.titlesOnly()) {
            Page<SearchResultsDto.PostWithThreadDto> posts = toPostResults(postRepository.findAll(
                    SearchSpecifications.posts(pattern, categoryId, filters),
                    PageRequest.of(0, MAX_RESULTS, SearchSpecifications.postSort(filters.order()))),
                    viewerUsername);
            postPage = new PageResponse<>(posts.getContent(), posts.getNumber(), posts.getSize(),
                    posts.getTotalElements(), posts.getTotalPages());
        }
        PageResponse<MemberCardDto> memberPage = filters.titlesOnly() || categoryId != null
                ? emptyPage() : searchMembers(query);
        return new SearchResultsDto(query, threadPage, postPage, memberPage);
    }

    private static <T> PageResponse<T> emptyPage() {
        return new PageResponse<>(java.util.List.of(), 0, MAX_RESULTS, 0, 0);
    }

    private String normalizeQuery(String rawQuery) {
        if (rawQuery == null) {
            return "";
        }
        return rawQuery.trim();
    }

    private PageResponse<ThreadListItemDto> searchThreads(String pattern) {
        Page<ForumThread> byTitle = threadRepository.searchByTitle(pattern, newestFirst(MAX_RESULTS));
        java.util.List<ForumThread> merged = mergedThreadMatches(byTitle, pattern, MAX_RESULTS);
        long total = byTitle.getTotalElements() + (merged.size() - byTitle.getContent().size());
        java.util.List<ThreadListItemDto> items = threadService.toListItems(merged);
        int totalPages = (int) Math.max(1, Math.ceil(total / (double) MAX_RESULTS));
        return new PageResponse<>(items, 0, MAX_RESULTS, total, totalPages);
    }

    private static Pageable newestFirst(int limit) {
        return PageRequest.of(0, limit, Sort.by(Sort.Direction.DESC, "lastPostAt"));
    }

    /**
     * Threads matching a keyword by title, by carrying a tag with that name
     * or by living in a forum with that name, newest first, capped to limit.
     */
    private java.util.List<ForumThread> mergedThreadMatches(String pattern, int limit) {
        return mergedThreadMatches(threadRepository.searchByTitle(pattern, newestFirst(limit)), pattern, limit);
    }

    /**
     * Same merge over a page of title matches the caller already holds: the
     * full search needs that page for its total and used to run the title
     * query twice, once for the count and once more inside the merge.
     */
    private java.util.List<ForumThread> mergedThreadMatches(Page<ForumThread> byTitle, String pattern,
            int limit) {
        Pageable page = newestFirst(limit);
        // la consulta de etiquetas ya ordena en el propio JPQL: un Sort aquí se
        // resolvería contra la entidad raíz (ThreadTag) y fallaría
        Pageable unsorted = PageRequest.of(0, limit);
        java.util.List<ForumThread> merged = new ArrayList<>(byTitle.getContent());
        if (merged.size() < limit) {
            Set<Long> seen = new HashSet<>();
            merged.forEach(thread -> seen.add(thread.getId()));
            for (ForumThread extra : threadTagRepository.searchThreadsByTagPattern(pattern, unsorted)) {
                if (merged.size() >= limit) {
                    break;
                }
                if (seen.add(extra.getId())) {
                    merged.add(extra);
                }
            }
            for (ForumThread extra : threadRepository.searchByCategoryName(pattern, page)) {
                if (merged.size() >= limit) {
                    break;
                }
                if (seen.add(extra.getId())) {
                    merged.add(extra);
                }
            }
            if (merged.size() > 1) {
                merged.sort(Comparator.comparing(ForumThread::getLastPostAt,
                        Comparator.nullsLast(Comparator.naturalOrder())).reversed());
            }
        }
        return merged;
    }

    private PageResponse<SearchResultsDto.PostWithThreadDto> searchPosts(String pattern, String viewerUsername) {
        Page<SearchResultsDto.PostWithThreadDto> posts = toPostResults(postRepository
                .searchByContent(pattern, PageRequest.of(0, MAX_RESULTS, Sort.by(Sort.Direction.DESC, "createdAt"))),
                viewerUsername);
        return new PageResponse<>(posts.getContent(), posts.getNumber(), posts.getSize(), posts.getTotalElements(),
                posts.getTotalPages());
    }

    private PageResponse<MemberCardDto> searchMembers(String rawQuery) {
        Pageable pageable = PageRequest.of(0, MAX_RESULTS, Sort.by(Sort.Direction.DESC, "postCount"));
        Page<ForumUser> members = userRepository.findByUsernameContainingIgnoreCase(rawQuery, pageable);
        java.util.Map<Long, MemberCardDto> cards = userMapper.toCards(members.getContent());
        return new PageResponse<>(members.map(member -> cards.get(member.getId())).getContent(),
                members.getNumber(), members.getSize(), members.getTotalElements(), members.getTotalPages());
    }

    /**
     * Maps the matching messages as the viewer sees them, reactions and ignores
     * in one round trip each instead of one pair per row.
     */
    private Page<SearchResultsDto.PostWithThreadDto> toPostResults(Page<Post> posts, String viewerUsername) {
        Page<PostDto> dtos = postService.toPage(posts, viewerUsername);
        java.util.Iterator<PostDto> mapped = dtos.getContent().iterator();
        return posts.map(post -> {
            PostDto postDto = mapped.next();
            return new SearchResultsDto.PostWithThreadDto(postDto, post.getThread().getId(),
                    post.getThread().getPublicKey(),
                    post.getThread().getTitle(),
                    post.getThread().getCategory().getSlug(),
                    post.getThread().getCategory().getName());
        });
    }
}
