package com.serenity.forum.search;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.post.Post;
import com.serenity.forum.post.PostDto;
import com.serenity.forum.post.PostRepository;
import com.serenity.forum.post.PostService;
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

/**
 * Keyword search across threads, messages and members.
 */
@Service
public class SearchService {

    private static final int MAX_RESULTS = 10;
    private static final int MIN_QUERY_LENGTH = 2;

    private final ForumThreadRepository threadRepository;
    private final PostRepository postRepository;
    private final UserRepository userRepository;
    private final ThreadService threadService;
    private final PostService postService;
    private final UserMapper userMapper;

    public SearchService(ForumThreadRepository threadRepository,
            PostRepository postRepository, UserRepository userRepository, ThreadService threadService,
            PostService postService, UserMapper userMapper) {
        this.threadRepository = threadRepository;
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
    public SearchResultsDto byAuthor(String rawUsername) {
        ForumUser author = userRepository.findByUsernameIgnoreCase(rawUsername.trim())
                .orElseThrow(() -> new NotFoundException("Miembro", rawUsername.trim()));
        PageResponse<ThreadListItemDto> threadPage;
        PageResponse<SearchResultsDto.PostWithThreadDto> postPage;
        PageResponse<MemberCardDto> memberPage;
        Page<ThreadListItemDto> threadItems = threadRepository
                .findByAuthorIdAndDeletedFalseOrderByLastPostAtDesc(author.getId(),
                        PageRequest.of(0, MAX_RESULTS, Sort.by(Sort.Direction.DESC, "lastPostAt")))
                .map(threadService::toListItem);
        threadPage = new PageResponse<>(threadItems.getContent(), threadItems.getNumber(),
                threadItems.getSize(), threadItems.getTotalElements(), threadItems.getTotalPages());
        Page<SearchResultsDto.PostWithThreadDto> postItems = postRepository
                .findByAuthorIdOrderByCreatedAtDesc(author.getId(),
                        PageRequest.of(0, MAX_RESULTS, Sort.by(Sort.Direction.DESC, "createdAt")))
                .map(this::toPostResult);
        postPage = new PageResponse<>(postItems.getContent(), postItems.getNumber(), postItems.getSize(),
                postItems.getTotalElements(), postItems.getTotalPages());
        memberPage = new PageResponse<>(java.util.List.of(userMapper.toCard(author)), 0, 1, 1, 0);
        return new SearchResultsDto(author.getUsername(), threadPage, postPage, memberPage);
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
        String pattern = "%" + query.toLowerCase() + "%";
        java.util.List<QuickResultsDto.QuickThread> threads = threadRepository
                .searchByTitle(pattern, PageRequest.of(0, 4, Sort.by(Sort.Direction.DESC, "lastPostAt")))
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
     * Runs a search over every content type. Returns up to ten results per section.
     */
    @Transactional(readOnly = true)
    public SearchResultsDto search(String rawQuery) {
        String query = normalizeQuery(rawQuery);
        if (query.length() < MIN_QUERY_LENGTH) {
            throw new BadRequestException("La búsqueda necesita al menos " + MIN_QUERY_LENGTH + " caracteres.");
        }
        String pattern = "%" + query.toLowerCase() + "%";
        return new SearchResultsDto(query, searchThreads(pattern), searchPosts(pattern), searchMembers(query));
    }

    private String normalizeQuery(String rawQuery) {
        if (rawQuery == null) {
            return "";
        }
        return rawQuery.trim();
    }

    private PageResponse<ThreadListItemDto> searchThreads(String pattern) {
        Page<ThreadListItemDto> threads = threadRepository
                .searchByTitle(pattern, PageRequest.of(0, MAX_RESULTS, Sort.by(Sort.Direction.DESC, "lastPostAt")))
                .map(threadService::toListItem);
        return new PageResponse<>(threads.getContent(), threads.getNumber(), threads.getSize(),
                threads.getTotalElements(), threads.getTotalPages());
    }

    private PageResponse<SearchResultsDto.PostWithThreadDto> searchPosts(String pattern) {
        Page<SearchResultsDto.PostWithThreadDto> posts = postRepository
                .searchByContent(pattern, PageRequest.of(0, MAX_RESULTS, Sort.by(Sort.Direction.DESC, "createdAt")))
                .map(this::toPostResult);
        return new PageResponse<>(posts.getContent(), posts.getNumber(), posts.getSize(), posts.getTotalElements(),
                posts.getTotalPages());
    }

    private PageResponse<MemberCardDto> searchMembers(String rawQuery) {
        Pageable pageable = PageRequest.of(0, MAX_RESULTS, Sort.by(Sort.Direction.DESC, "postCount"));
        Page<MemberCardDto> members = userRepository
                .findByUsernameContainingIgnoreCase(rawQuery, pageable)
                .map(userMapper::toCard);
        return new PageResponse<>(members.getContent(), members.getNumber(), members.getSize(),
                members.getTotalElements(), members.getTotalPages());
    }

    private SearchResultsDto.PostWithThreadDto toPostResult(Post post) {
        PostDto postDto = postService.toDto(post, null);
        return new SearchResultsDto.PostWithThreadDto(postDto, post.getThread().getId(),
                post.getThread().getTitle());
    }
}
