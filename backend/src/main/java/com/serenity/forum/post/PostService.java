package com.serenity.forum.post;

import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.WriteAccess;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.thread.ForumThreadRepository;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserMapper;
import com.serenity.forum.user.UserRepository;
import com.serenity.forum.watch.ThreadWatchRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;

/**
 * Message use cases: rendering thread pages, replying, liking, editing and moderation.
 */
@Service
public class PostService {

    private final PostRepository postRepository;
    private final PostReactionRepository postReactionRepository;
    private final PostReactionService postReactionService;
    private final ForumThreadRepository threadRepository;
    private final UserRepository userRepository;
    private final UserMapper userMapper;
    private final ThreadWatchRepository watchRepository;

    public PostService(PostRepository postRepository, PostReactionRepository postReactionRepository,
            PostReactionService postReactionService, ForumThreadRepository threadRepository,
            UserRepository userRepository, UserMapper userMapper, ThreadWatchRepository watchRepository) {
        this.postRepository = postRepository;
        this.postReactionRepository = postReactionRepository;
        this.postReactionService = postReactionService;
        this.threadRepository = threadRepository;
        this.userRepository = userRepository;
        this.userMapper = userMapper;
        this.watchRepository = watchRepository;
    }

    /**
     * Persists the first message of a newly created thread.
     */
    @Transactional
    public Post createStarterPost(ForumThread thread, ForumUser author, String content) {
        WriteAccess.requireWritable(author);
        return saveNewPost(thread, author, content);
    }

    /**
     * Persists a reply message. Callers keep thread and author counters up to date.
     */
    @Transactional
    public Post createReply(ForumThread thread, ForumUser author, String content) {
        WriteAccess.requireWritable(author);
        return saveNewPost(thread, author, content);
    }

    private Post saveNewPost(ForumThread thread, ForumUser author, String content) {
        Post post = new Post();
        post.setThread(thread);
        post.setAuthor(author);
        post.setContent(content);
        return postRepository.save(post);
    }

    /**
     * Renders one page of messages of a thread with its reaction summary.
     */
    @Transactional(readOnly = true)
    public Page<PostDto> pageOfThread(ForumThread thread, int page, int size, String viewerUsername) {
        Pageable pageable = PageRequest.of(page, size);
        ForumUser viewer = findViewer(viewerUsername);
        Page<Post> posts = postRepository.findByThreadIdOrderByCreatedAtAsc(thread.getId(), pageable);
        List<Long> ids = posts.map(Post::getId).getContent();
        Map<Long, List<PostReaction>> grouped = postReactionService.groupByPost(ids);
        return posts.map(post -> toDto(post, viewer, grouped.getOrDefault(post.getId(), List.of())));
    }

    /**
     * Loads the latest messages across the forum for the "what's new" feed.
     */
    @Transactional(readOnly = true)
    public Page<Post> findLatest(Pageable pageable) {
        return postRepository.findLatest(pageable);
    }

    /**
     * Builds the DTO of a single message, loading its reactions on the fly.
     */
    @Transactional(readOnly = true)
    public PostDto toDto(Post post, ForumUser viewer) {
        List<PostReaction> reactions = postReactionRepository.findByPostIdIn(List.of(post.getId()));
        return toDto(post, viewer, reactions);
    }

    private PostDto toDto(Post post, ForumUser viewer, List<PostReaction> reactions) {
        ReactionResultDto summary = postReactionService.summarize(post, reactions, viewer);
        return new PostDto(post.getId(), post.getContent(), post.getCreatedAt(),
                userMapper.toCard(post.getAuthor()), post.getAuthor().getSignature(),
                summary.reactionScore(), summary.myReaction(), summary.reactions());
    }

    /**
     * Edits a message. Only its author or a staff member may edit it.
     */
    @Transactional
    public PostDto edit(Long postId, String username, EditPostRequest request) {
        Post post = postRepository.findWithRelationsById(postId)
                .orElseThrow(() -> new NotFoundException("Mensaje", postId));
        ForumUser editor = requireUser(username);
        requireAuthorOrStaff(post, editor);
        WriteAccess.requireWritable(editor);
        post.setContent(request.content());
        return toDto(post, editor);
    }

    /**
     * Deletes a message. Deleting the only message of a thread removes the whole thread.
     */
    @Transactional
    public void delete(Long postId, String username) {
        Post post = postRepository.findWithRelationsById(postId)
                .orElseThrow(() -> new NotFoundException("Mensaje", postId));
        ForumUser requester = requireUser(username);
        requireAuthorOrStaff(post, requester);
        ForumThread thread = post.getThread();
        if (postRepository.countByThreadId(thread.getId()) <= 1) {
            deleteWholeThread(thread);
        } else {
            deleteSinglePost(thread, post);
        }
    }

    private void deleteWholeThread(ForumThread thread) {
        removeLikeCountersOfThread(thread);
        watchRepository.deleteByThreadId(thread.getId());
        postRepository.deleteByThreadId(thread.getId());
        ForumUser author = thread.getAuthor();
        author.setPostCount(Math.max(0, author.getPostCount() - 1));
        threadRepository.delete(thread);
    }

    private void deleteSinglePost(ForumThread thread, Post post) {
        removeLikeCounters(post);
        postReactionRepository.deleteByPostId(post.getId());
        post.getAuthor().setPostCount(Math.max(0, post.getAuthor().getPostCount() - 1));
        thread.setReplyCount(Math.max(0, thread.getReplyCount() - 1));
        postRepository.delete(post);
    }

    private void removeLikeCountersOfThread(ForumThread thread) {
        postRepository.findByThreadIdOrderByCreatedAtAsc(thread.getId(), Pageable.ofSize(1000))
                .forEach(this::removeLikeCounters);
    }

    private void removeLikeCounters(Post post) {
        ForumUser author = post.getAuthor();
        author.setLikesReceived(Math.max(0, author.getLikesReceived() - post.getLikeCount()));
    }

    private void requireAuthorOrStaff(Post post, ForumUser user) {
        boolean isAuthor = post.getAuthor().getId().equals(user.getId());
        if (!isAuthor && !user.isStaff()) {
            throw new ForbiddenException("Solo el autor o el equipo de moderación pueden hacer esto.");
        }
    }

    private ForumUser findViewer(String username) {
        if (username == null) {
            return null;
        }
        return userRepository.findByUsername(username).orElse(null);
    }

    private ForumUser requireUser(String username) {
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
    }
}
