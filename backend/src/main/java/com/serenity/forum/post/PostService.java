package com.serenity.forum.post;

import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.WriteAccess;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.thread.ForumThreadRepository;
import com.serenity.forum.trophy.TrophyService;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserMapper;
import com.serenity.forum.user.UserRepository;
import com.serenity.forum.watch.ThreadWatchRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Message use cases: rendering thread pages, replying, liking, editing and moderation.
 */
@Service
public class PostService {

    private final PostRepository postRepository;
    private final PostLikeRepository postLikeRepository;
    private final ForumThreadRepository threadRepository;
    private final UserRepository userRepository;
    private final UserMapper userMapper;
    private final TrophyService trophyService;
    private final ThreadWatchRepository watchRepository;

    public PostService(PostRepository postRepository, PostLikeRepository postLikeRepository,
            ForumThreadRepository threadRepository, UserRepository userRepository, UserMapper userMapper,
            TrophyService trophyService, ThreadWatchRepository watchRepository) {
        this.postRepository = postRepository;
        this.postLikeRepository = postLikeRepository;
        this.threadRepository = threadRepository;
        this.userRepository = userRepository;
        this.userMapper = userMapper;
        this.trophyService = trophyService;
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
     * Renders one page of messages of a thread, annotating whether the caller liked each message.
     */
    @Transactional(readOnly = true)
    public Page<PostDto> pageOfThread(ForumThread thread, int page, int size, String viewerUsername) {
        Pageable pageable = PageRequest.of(page, size);
        ForumUser viewer = findViewer(viewerUsername);
        return postRepository.findByThreadIdOrderByCreatedAtAsc(thread.getId(), pageable)
                .map(post -> toDto(post, viewer));
    }

    /**
     * Loads the latest messages across the forum for the "what's new" feed.
     */
    @Transactional(readOnly = true)
    public Page<Post> findLatest(Pageable pageable) {
        return postRepository.findLatest(pageable);
    }

    /**
     * Builds the DTO of a single message.
     */
    @Transactional(readOnly = true)
    public PostDto toDto(Post post, ForumUser viewer) {
        boolean likedByMe = viewer != null
                && postLikeRepository.existsByPostIdAndUserId(post.getId(), viewer.getId());
        return new PostDto(post.getId(), post.getContent(), post.getCreatedAt(), post.getLikeCount(), likedByMe,
                userMapper.toCard(post.getAuthor()));
    }

    /**
     * Toggles the caller's like on a message and updates all affected counters and trophies.
     */
    @Transactional
    public LikeResultDto toggleLike(Long postId, String username) {
        Post post = postRepository.findWithRelationsById(postId)
                .orElseThrow(() -> new NotFoundException("Mensaje", postId));
        ForumUser liker = requireUser(username);
        WriteAccess.requireWritable(liker);
        boolean liked = postLikeRepository.existsByPostIdAndUserId(post.getId(), liker.getId());
        ForumUser author = post.getAuthor();
        if (liked) {
            postLikeRepository.deleteByPostId(post.getId());
            post.setLikeCount(post.getLikeCount() - 1);
            author.setLikesReceived(author.getLikesReceived() - 1);
        } else {
            PostLike like = new PostLike();
            like.setPost(post);
            like.setUser(liker);
            postLikeRepository.save(like);
            post.setLikeCount(post.getLikeCount() + 1);
            author.setLikesReceived(author.getLikesReceived() + 1);
        }
        trophyService.awardNewTrophies(author);
        return new LikeResultDto(!liked, post.getLikeCount());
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
        postLikeRepository.deleteByPostId(post.getId());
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
