package com.serenity.forum.post;

import com.serenity.forum.automod.WordFilterAction;
import com.serenity.forum.automod.WordFilterDecision;
import com.serenity.forum.automod.WordFilterService;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.WriteAccess;
import com.serenity.forum.edithistory.EditHistoryService;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.thread.ForumThreadRepository;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import com.serenity.forum.watch.ThreadWatchRepository;
import java.util.Optional;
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

    private final int quarantineThreshold;

    private final PostRepository postRepository;
    private final PostReactionRepository postReactionRepository;
    private final ForumThreadRepository threadRepository;
    private final UserRepository userRepository;
    private final ThreadWatchRepository watchRepository;
    private final EditHistoryService editHistory;
    private final PostDtoAssembler assembler;
    private final WordFilterService wordFilters;

    @java.lang.SuppressWarnings("checkstyle:ParameterNumber")
    public PostService(PostRepository postRepository, PostReactionRepository postReactionRepository,
            ForumThreadRepository threadRepository, UserRepository userRepository,
            ThreadWatchRepository watchRepository, EditHistoryService editHistory, PostDtoAssembler assembler,
            WordFilterService wordFilters, com.serenity.forum.config.AppProperties properties) {
        this.postRepository = postRepository;
        this.postReactionRepository = postReactionRepository;
        this.threadRepository = threadRepository;
        this.userRepository = userRepository;
        this.watchRepository = watchRepository;
        this.editHistory = editHistory;
        this.assembler = assembler;
        this.wordFilters = wordFilters;
        this.quarantineThreshold = properties.moderation() == null ? 3 : properties.moderation().quarantineFirstPosts();
    }

    /**
     * Persists the first message of a newly created thread.
     */
    @Transactional
    public Post createStarterPost(ForumThread thread, ForumUser author, String content, boolean sensitiveContent) {
        WriteAccess.requireWritable(author);
        return saveNewPost(thread, author, content, sensitiveContent, true);
    }

    /** Opening message with an explicit quarantine decision (demo seed). */
    @Transactional
    public Post createStarterPost(ForumThread thread, ForumUser author, String content, boolean sensitiveContent,
            boolean quarantine) {
        WriteAccess.requireWritable(author);
        return saveNewPost(thread, author, content, sensitiveContent, quarantine);
    }

    /** Opening message of the demo seed and system flows: never quarantined. */
    @Transactional
    public Post createStarterPost(ForumThread thread, ForumUser author, String content) {
        return saveNewPost(thread, author, content, false, false);
    }

    /**
     * Persists a reply message. Callers keep thread and author counters up to date.
     */
    @Transactional
    public Post createReply(ForumThread thread, ForumUser author, String content, boolean sensitiveContent) {
        WriteAccess.requireWritable(author);
        return saveNewPost(thread, author, content, sensitiveContent, true);
    }

    /** Reply with an explicit quarantine decision (demo seed). */
    @Transactional
    public Post createReply(ForumThread thread, ForumUser author, String content, boolean sensitiveContent,
            boolean quarantine) {
        WriteAccess.requireWritable(author);
        return saveNewPost(thread, author, content, sensitiveContent, quarantine);
    }

    /**
     * Persists a brand new message applying the two automatic moderation rules:
     * the word filters and the anti-spam quarantine of fresh accounts.
     *
     * @param moderate true for real community messages; false for the demo seed
     *                 and the system flows, which are never screened
     */
    private Post saveNewPost(ForumThread thread, ForumUser author, String content, boolean sensitiveContent,
            boolean moderate) {
        Optional<WordFilterDecision> verdict = moderate
                ? wordFilters.screen(content, author)
                : Optional.empty();
        if (verdict.isPresent() && verdict.get().action() == WordFilterAction.BLOCK) {
            throw new BadRequestException("Tu mensaje contiene una expresión no permitida por las normas del foro.");
        }
        Post post = new Post();
        post.setThread(thread);
        post.setAuthor(author);
        post.setContent(content);
        post.setSensitiveContent(sensitiveContent);
        // The word filters hold a message explicitly, and the anti-spam rule
        // holds the first messages of a fresh account. Either is enough.
        boolean antiSpam = moderate && quarantineThreshold > 0 && author.getPostCount() < quarantineThreshold;
        post.setQuarantined(antiSpam || verdict.isPresent());
        return postRepository.save(post);
    }

    /**
     * Renders one page of messages of a thread with its reaction summary.
     */
    @Transactional(readOnly = true)
    public Page<PostDto> pageOfThread(ForumThread thread, int page, int size, String viewerUsername) {
        Pageable pageable = PageRequest.of(page, size);
        ForumUser viewer = findViewer(viewerUsername);
        boolean staff = viewer != null && (viewer.isStaff() || viewer.isAdmin());
        Page<Post> posts = staff || viewer == null
                ? postRepository.findPageByThreadId(thread.getId(), pageable)
                : postRepository.findVisiblePageByThreadId(thread.getId(), viewer.getId(), pageable);
        return assembler.toPage(posts, viewer);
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
        return assembler.toDto(post, viewer);
    }

    /**
     * Edits a message. Only its author or a staff member may edit it. The
     * previous content is snapshotted into the edit history.
     */
    @Transactional
    public PostDto edit(Long postId, String username, EditPostRequest request) {
        Post post = postRepository.findWithRelationsById(postId)
                .orElseThrow(() -> new NotFoundException("Mensaje", postId));
        ForumUser editor = requireUser(username);
        requireAuthorOrStaff(post, editor);
        WriteAccess.requireWritable(editor);
        editHistory.recordPreviousContent(post, editor, request.reason());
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
        remove(post);
    }

    /**
     * Removes a message with everything that hangs from it (reactions, edit
     * revisions and the reports pointing at it) and keeps the counters of its
     * author and its thread straight. When it was the only message of the
     * thread, the thread goes with it and takes its poll, bookmarks and watches
     * along. Callers authorize the removal themselves: the member endpoint
     * checks the authorship and the staff queue checks its own permission.
     */
    @Transactional
    public void remove(Post post) {
        ForumThread thread = post.getThread();
        if (postRepository.countByThreadId(thread.getId()) <= 1) {
            deleteWholeThread(thread, post);
        } else {
            deleteSinglePost(thread, post);
        }
    }

    /**
     * Removes the thread that has just lost its only message. The message is
     * deleted as an entity, never with a bulk statement: a bulk delete would
     * leave it managed in the session while its thread disappears, and the flush
     * would refuse to write a message whose thread is already gone.
     */
    private void deleteWholeThread(ForumThread thread, Post onlyPost) {
        removeLikeCounters(onlyPost);
        postReactionRepository.deleteByThreadId(thread.getId());
        clearBestAnswer(thread, onlyPost);
        ForumUser author = onlyPost.getAuthor();
        author.setPostCount(Math.max(0, author.getPostCount() - 1));
        watchRepository.deleteByThreadId(thread.getId());
        postRepository.delete(onlyPost);
        threadRepository.delete(thread);
    }

    private void deleteSinglePost(ForumThread thread, Post post) {
        removeLikeCounters(post);
        postReactionRepository.deleteByPostId(post.getId());
        clearBestAnswer(thread, post);
        post.getAuthor().setPostCount(Math.max(0, post.getAuthor().getPostCount() - 1));
        thread.setReplyCount(Math.max(0, thread.getReplyCount() - 1));
        postRepository.delete(post);
    }

    /** The solved mark of a thread cannot outlive the message it points at. */
    private void clearBestAnswer(ForumThread thread, Post post) {
        if (post.getId().equals(thread.getBestAnswerPostId())) {
            thread.setBestAnswerPostId(null);
        }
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
