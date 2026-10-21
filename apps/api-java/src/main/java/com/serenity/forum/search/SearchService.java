package com.serenity.forum.search;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.post.Post;
import com.serenity.forum.post.PostDto;
import com.serenity.forum.post.PostRepository;
import com.serenity.forum.post.PostService;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.thread.ForumThreadRepository;
import com.serenity.forum.thread.ThreadListItemDto;
import com.serenity.forum.thread.ThreadService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.MemberCardDto;
import com.serenity.forum.user.UserMapper;
import com.serenity.forum.user.UserRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/**
 * Keyword search across threads, messages and members. Threads and messages
 * are answered by the forum's own inverted index (ADR 0025): every term of
 * the query must appear —in the title, tags or forum name of a thread, in
 * the text of a message—, accents and plurals folded, best match first
 * unless another order is asked for. Members keep matching by username
 * fragment, as the member list does.
 */
@Service
public class SearchService {

    private static final int MAX_RESULTS = 10;
    private static final int QUICK_RESULTS = 4;
    private static final int MIN_QUERY_LENGTH = 2;
    /** Longest query accepted; the SPA box has the same ceiling. */
    static final int MAX_QUERY_LENGTH = 200;
    /** Most terms one query may carry after folding and stop words. */
    static final int MAX_QUERY_TERMS = 12;

    private final ForumThreadRepository threadRepository;
    private final PostRepository postRepository;
    private final UserRepository userRepository;
    private final ThreadService threadService;
    private final PostService postService;
    private final UserMapper userMapper;
    private final SearchIndexQuery index;

    public SearchService(ForumThreadRepository threadRepository, PostRepository postRepository,
            UserRepository userRepository, ThreadService threadService, PostService postService,
            UserMapper userMapper, SearchIndexQuery index) {
        this.threadRepository = threadRepository;
        this.postRepository = postRepository;
        this.userRepository = userRepository;
        this.threadService = threadService;
        this.postService = postService;
        this.userMapper = userMapper;
        this.index = index;
    }

    /**
     * "Find all content" of one member, XenForo style: their discussions and
     * messages, newest first, plus the member card itself.
     */
    @Transactional(readOnly = true)
    public SearchResultsDto byAuthor(String rawUsername, String viewerUsername) {
        ForumUser author = requireAuthor(rawUsername);
        Page<ThreadListItemDto> threadItems = threadService.toListItems(threadRepository
                .findByAuthorIdAndDeletedFalseAndAwaitingReviewFalseOrderByLastPostAtDesc(author.getId(),
                        PageRequest.of(0, MAX_RESULTS, Sort.by(Sort.Direction.DESC, "lastPostAt"))));
        Page<SearchResultsDto.PostWithThreadDto> postItems = toPostResults(postRepository
                .findVisibleByAuthorId(author.getId(),
                        PageRequest.of(0, MAX_RESULTS, Sort.by(Sort.Direction.DESC, "createdAt"))), viewerUsername);
        return new SearchResultsDto(author.getUsername(), toResponse(threadItems), toResponse(postItems),
                cardOf(author));
    }

    /**
     * Keyword search scoped to the content of ONE member, the classic
     * "search this member's content for...": their matching discussions and
     * messages, best match first, plus the member card for context.
     */
    @Transactional(readOnly = true)
    public SearchResultsDto searchByAuthor(String rawQuery, String rawUsername, String viewerUsername) {
        String query = requireQuery(rawQuery);
        ForumUser author = requireAuthor(rawUsername);
        List<String> terms = SearchAnalyzer.queryTerms(query);
        SearchIndexQuery.Scope scope = new SearchIndexQuery.Scope(null, null, author.getId(),
                SearchFilters.DEFAULT_ORDER, MAX_RESULTS);
        return new SearchResultsDto(query, searchThreads(terms, scope), searchPosts(terms, scope, viewerUsername),
                cardOf(author));
    }

    /**
     * Live dropdown results: up to four visible threads and four members.
     * Silent empty result when the query is too short.
     */
    @Transactional(readOnly = true)
    public QuickResultsDto quick(String rawQuery) {
        String query = normalizeQuery(rawQuery);
        List<String> terms = query.length() < MIN_QUERY_LENGTH || query.length() > MAX_QUERY_LENGTH
                ? List.of() : SearchAnalyzer.queryTerms(query);
        if (terms.isEmpty() || terms.size() > MAX_QUERY_TERMS) {
            return new QuickResultsDto(List.of(), List.of());
        }
        SearchIndexQuery.Hits hits = index.threads(terms,
                new SearchIndexQuery.Scope(null, null, null, SearchFilters.DEFAULT_ORDER, QUICK_RESULTS));
        List<QuickResultsDto.QuickThread> threads = loadThreads(hits.ids()).stream()
                .map(thread -> new QuickResultsDto.QuickThread(thread.getId(), thread.getTitle(),
                        thread.getCategory().getSlug(), thread.getReplyCount()))
                .toList();
        List<QuickResultsDto.QuickMember> members = userRepository
                .findByUsernameContainingIgnoreCase(query, PageRequest.of(0, QUICK_RESULTS,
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
     * resolved by the controller. A titles-only search leaves the message
     * and member sections empty; a forum filter also skips the members, who
     * belong to no forum.
     */
    @Transactional(readOnly = true)
    public SearchResultsDto search(String rawQuery, String viewerUsername, SearchFilters filters) {
        String query = requireQuery(rawQuery);
        List<String> terms = SearchAnalyzer.queryTerms(query);
        SearchIndexQuery.Scope scope = new SearchIndexQuery.Scope(filters.categoryId(), filters.since(), null,
                filters.order(), MAX_RESULTS);
        PageResponse<ThreadListItemDto> threadPage = searchThreads(terms, scope);
        PageResponse<SearchResultsDto.PostWithThreadDto> postPage = filters.titlesOnly()
                ? emptyPage() : searchPosts(terms, scope, viewerUsername);
        PageResponse<MemberCardDto> memberPage = filters.titlesOnly() || filters.categoryId() != null
                ? emptyPage() : searchMembers(query);
        return new SearchResultsDto(query, threadPage, postPage, memberPage);
    }

    private String requireQuery(String rawQuery) {
        String query = normalizeQuery(rawQuery);
        if (query.length() < MIN_QUERY_LENGTH) {
            throw new BadRequestException("La búsqueda necesita al menos {0} caracteres.", MIN_QUERY_LENGTH);
        }
        // S-24: the index query grows with every term (one predicate and one
        // CASE branch each); a URL-sized query would compile hundreds of them.
        if (query.length() > MAX_QUERY_LENGTH) {
            throw new BadRequestException("La búsqueda no puede superar los {0} caracteres.", MAX_QUERY_LENGTH);
        }
        if (SearchAnalyzer.queryTerms(query).size() > MAX_QUERY_TERMS) {
            throw new BadRequestException("La búsqueda admite como mucho {0} palabras.", MAX_QUERY_TERMS);
        }
        return query;
    }

    private ForumUser requireAuthor(String rawUsername) {
        return userRepository.findByUsernameIgnoreCase(rawUsername.trim())
                // A deleted account is a tombstone: neither its card nor its
                // messages are searchable, as in every other public listing.
                .filter(found -> !found.isDeleted())
                .orElseThrow(() -> new NotFoundException("Miembro", rawUsername.trim()));
    }

    private static String normalizeQuery(String rawQuery) {
        return rawQuery == null ? "" : rawQuery.trim();
    }

    private static <T> PageResponse<T> emptyPage() {
        return new PageResponse<>(List.of(), 0, MAX_RESULTS, 0, 0);
    }

    private static <T> PageResponse<T> toResponse(Page<T> page) {
        return new PageResponse<>(page.getContent(), page.getNumber(), page.getSize(), page.getTotalElements(),
                page.getTotalPages());
    }

    private PageResponse<MemberCardDto> cardOf(ForumUser author) {
        return new PageResponse<>(List.of(userMapper.toCard(author)), 0, 1, 1, 0);
    }

    private PageResponse<ThreadListItemDto> searchThreads(List<String> terms, SearchIndexQuery.Scope scope) {
        SearchIndexQuery.Hits hits = index.threads(terms, scope);
        Page<ForumThread> page = new PageImpl<>(loadThreads(hits.ids()), pageOf(scope), hits.total());
        return toResponse(threadService.toListItems(page));
    }

    private PageResponse<SearchResultsDto.PostWithThreadDto> searchPosts(List<String> terms,
            SearchIndexQuery.Scope scope, String viewerUsername) {
        SearchIndexQuery.Hits hits = index.posts(terms, scope);
        List<Post> posts = hits.ids().isEmpty() ? List.of()
                : inOrder(hits.ids(), postRepository.findWithThreadAndCategoryByIdIn(hits.ids()), Post::getId);
        Page<Post> page = new PageImpl<>(posts, pageOf(scope), hits.total());
        return toResponse(toPostResults(page, viewerUsername));
    }

    private List<ForumThread> loadThreads(List<Long> ids) {
        return ids.isEmpty() ? List.of()
                : inOrder(ids, threadRepository.findWithAuthorAndCategoryByIdIn(ids), ForumThread::getId);
    }

    private static Pageable pageOf(SearchIndexQuery.Scope scope) {
        return PageRequest.of(0, scope.limit());
    }

    /** The index ranks; the entity load does not keep that order, so it is restored here. */
    private static <T> List<T> inOrder(List<Long> ids, List<T> loaded, Function<T, Long> idOf) {
        Map<Long, T> byId = new HashMap<>();
        loaded.forEach(item -> byId.put(idOf.apply(item), item));
        List<T> ordered = new ArrayList<>(ids.size());
        for (Long id : ids) {
            T item = byId.get(id);
            if (item != null) {
                ordered.add(item);
            }
        }
        return ordered;
    }

    private PageResponse<MemberCardDto> searchMembers(String rawQuery) {
        Pageable pageable = PageRequest.of(0, MAX_RESULTS, Sort.by(Sort.Direction.DESC, "postCount"));
        Page<ForumUser> members = userRepository.findByUsernameContainingIgnoreCase(rawQuery, pageable);
        Map<Long, MemberCardDto> cards = userMapper.toCards(members.getContent());
        return toResponse(members.map(member -> cards.get(member.getId())));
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
