package com.serenity.forum.post;

import com.serenity.forum.common.Pagination;
import com.serenity.forum.access.AuditService;
import com.serenity.forum.audit.AuditActors;
import com.serenity.forum.automod.WordFilterAction;
import com.serenity.forum.automod.WordFilterDecision;
import com.serenity.forum.automod.WordFilterService;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.RowLocks;
import com.serenity.forum.common.WriteAccess;
import com.serenity.forum.common.i18n.MessageKey;
import com.serenity.forum.edithistory.EditHistoryService;
import com.serenity.forum.moderation.ContentAuthority;
import com.serenity.forum.safety.SafetySignalService;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import java.time.Instant;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Message use cases: rendering thread pages, replying, liking, editing and moderation.
 */
@Service
public class PostService {

    /** An account id that never exists: identity columns start at 1. */
    private static final Long NOBODY = -1L;

    private final int quarantineThreshold;

    private final PostRepository postRepository;
    private final UserRepository userRepository;
    private final EditHistoryService editHistory;
    private final PostDtoAssembler assembler;
    private final WordFilterService wordFilters;
    private final AuditService audit;
    private final SafetySignalService safety;
    private final ContentAuthority authority;
    private final RowLocks rowLocks;

    @SuppressWarnings("checkstyle:ParameterNumber")
    public PostService(PostRepository postRepository, UserRepository userRepository,
            EditHistoryService editHistory, PostDtoAssembler assembler,
            WordFilterService wordFilters, AuditService audit,
            com.serenity.forum.config.AppProperties properties, SafetySignalService safety,
            ContentAuthority authority, RowLocks rowLocks) {
        this.postRepository = postRepository;
        this.rowLocks = rowLocks;
        this.authority = authority;
        this.userRepository = userRepository;
        this.editHistory = editHistory;
        this.assembler = assembler;
        this.wordFilters = wordFilters;
        this.audit = audit;
        this.safety = safety;
        this.quarantineThreshold = properties.moderation() == null ? 3 : properties.moderation().quarantineFirstPosts();
    }

    /**
     * Persists the first message of a newly created thread.
     */
    @Transactional
    public Post createStarterPost(ForumThread thread, ForumUser author, String content, boolean sensitiveContent) {
        WriteAccess.requireWritable(author);
        return saveNewPost(thread, author, content, sensitiveContent, true, thread.getTitle());
    }

    /** Opening message with an explicit quarantine decision (demo seed). */
    @Transactional
    public Post createStarterPost(ForumThread thread, ForumUser author, String content, boolean sensitiveContent,
            boolean quarantine) {
        WriteAccess.requireWritable(author);
        return saveNewPost(thread, author, content, sensitiveContent, quarantine, thread.getTitle());
    }

    /** Opening message of the demo seed and system flows: never quarantined. */
    @Transactional
    public Post createStarterPost(ForumThread thread, ForumUser author, String content) {
        return saveNewPost(thread, author, content, false, false, null);
    }

    /**
     * Persists a reply message. Callers keep thread and author counters up to date.
     */
    @Transactional
    public Post createReply(ForumThread thread, ForumUser author, String content, boolean sensitiveContent) {
        WriteAccess.requireWritable(author);
        return saveNewPost(thread, author, content, sensitiveContent, true, null);
    }

    /** Reply with an explicit quarantine decision (demo seed). */
    @Transactional
    public Post createReply(ForumThread thread, ForumUser author, String content, boolean sensitiveContent,
            boolean quarantine) {
        WriteAccess.requireWritable(author);
        return saveNewPost(thread, author, content, sensitiveContent, quarantine, null);
    }

    /**
     * Persists a brand new message applying the two automatic moderation rules:
     * the word filters and the anti-spam quarantine of fresh accounts.
     *
     * @param moderate true for real community messages; false for the demo seed
     *                 and the system flows, which are never screened
     * @param title    the title of the thread when this message opens it, so
     *                 the filters read what the board will show: a forbidden
     *                 title refuses the thread and one to review holds the
     *                 opening (and with it the thread) like any other message
     */
    private Post saveNewPost(ForumThread thread, ForumUser author, String content, boolean sensitiveContent,
            boolean moderate, String title) {
        Optional<WordFilterDecision> verdict = moderate
                ? wordFilters.screen(title == null ? content : title + "\n" + content, author)
                : Optional.empty();
        if (verdict.isPresent() && verdict.get().action() == WordFilterAction.BLOCK) {
            throw new BadRequestException(WordFilterService.BLOCKED_MESSAGE);
        }
        Post post = new Post();
        post.setThread(thread);
        post.setAuthor(author);
        post.setContent(content);
        post.setSensitiveContent(sensitiveContent);
        // The word filters hold a message explicitly, and the anti-spam rule
        // holds the first messages of a fresh account. Either is enough. The
        // counter only grows with approved messages, so a newcomer stays under
        // review until the staff has let that many through, not after that many
        // attempts. The team is exempt, as it is from the word filters: it
        // moderates the queue, so a newly appointed moderator with a short
        // history used to see their own first messages held in it.
        boolean antiSpam = moderate && quarantineThreshold > 0 && !author.isStaff()
                && author.getPostCount() < quarantineThreshold;
        post.setQuarantined(antiSpam || verdict.isPresent());
        return postRepository.save(post);
    }

    /**
     * Renders one page of messages of a thread with its reaction summary, as
     * the given viewer sees it ({@code null} for a visitor). The caller has
     * already resolved the reader; looking the row up again here cost the
     * thread page one statement more per read.
     */
    @Transactional(readOnly = true)
    public Page<PostDto> pageOfThread(ForumThread thread, int page, int size, ForumUser viewer) {
        Pageable pageable = Pagination.limited(page, size);
        // Only the staff sees the quarantine of others. A guest used to take the
        // staff branch and so saw every held message —content included— while a
        // signed-in member did not; the anti-spam hold was invisible to exactly
        // the readers it exists for: visitors and crawlers.
        Page<Post> posts;
        if (thread.isDeleted() && thread.getDeletedAt() != null) {
            // Only the staff reaches a deleted thread: its messages left with it
            // and the filter hides them, so they are read by the deletion instant.
            posts = postRepository.findDeletedPageWithThreadAt(thread.getId(), thread.getDeletedAt(), pageable);
        } else if (seesEverything(viewer)) {
            posts = postRepository.findPageByThreadId(thread.getId(), pageable);
        } else {
            posts = postRepository.findVisiblePageByThreadId(thread.getId(), viewerIdOrNobody(viewer), pageable);
        }
        return assembler.toPage(posts, viewer);
    }

    /**
     * Locates a message inside its thread as the viewer would see the thread:
     * same order and same visibility as {@link #pageOfThread}, so the page it
     * names is the page that actually contains it.
     *
     * <p>A message that the viewer cannot see —somebody else's quarantine— is
     * not located, it is not found: locating it would confirm it exists, and
     * the page number would point at a slot that is empty for this reader.
     */
    @Transactional(readOnly = true)
    public PostLocationDto locate(Long postId, String viewerUsername, int size) {
        Post post = postRepository.findWithRelationsById(postId)
                .orElseThrow(() -> new NotFoundException("Mensaje", postId));
        ForumThread thread = post.getThread();
        ForumUser viewer = findViewer(viewerUsername);
        boolean staff = seesEverything(viewer);
        PostVisibility.require(post, viewer);
        int pageSize = Pagination.limited(0, size).getPageSize();
        long preceding = staff
                ? postRepository.countPrecedingInThread(thread.getId(), post.isPinned(), post.getCreatedAt(),
                        post.getId())
                : postRepository.countVisiblePrecedingInThread(thread.getId(), viewerIdOrNobody(viewer),
                        post.isPinned(), post.getCreatedAt(), post.getId());
        int page = (int) (preceding / pageSize);
        return new PostLocationDto(thread.getId(), thread.getPublicKey(), post.getId(), post.getPublicKey(), page,
                pageSize, preceding, post.isQuarantined());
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
     * Maps a page of messages as the viewer sees them —their own reaction and
     * the members they ignore—, with reactions and ignores loaded in one round
     * trip each. The global feed and the search used to map every message
     * for nobody, so a signed-in member found the messages of the people they
     * ignore uncollapsed there.
     */
    @Transactional(readOnly = true)
    public Page<PostDto> toPage(Page<Post> posts, String viewerUsername) {
        return assembler.toPage(posts, findViewer(viewerUsername));
    }

    /**
     * Ids of the message that opened each of the given threads.
     */
    @Transactional(readOnly = true)
    public Set<Long> openingPostIds(Collection<Long> threadIds) {
        if (threadIds.isEmpty()) {
            return Set.of();
        }
        return new HashSet<>(postRepository.findOpeningPostIds(threadIds));
    }

    /**
     * Edits a message. Only its author or a staff member may edit it. The
     * previous content is snapshotted into the edit history.
     *
     * <p>The new text goes through the same screenings as a new message. An
     * edit used to bypass both: a message could be published clean and then
     * rewritten into exactly what the word filters refuse, and a cry for help
     * typed into an old message was never seen. A BLOCK rule refuses the edit
     * and leaves the message as it was. A QUARANTINE rule holds an edited
     * reply for the staff the way it would hold a new one; on the opening
     * message of a thread —where holding would hide everybody's conversation—
     * it refuses the edit instead and asks for a rewording.</p>
     */
    @Transactional
    public PostDto edit(Long postId, String username, EditPostRequest request) {
        Post post = postRepository.findWithRelationsById(postId)
                .orElseThrow(() -> new NotFoundException("Mensaje", postId));
        ForumUser editor = requireUser(username);
        requireAuthorOrStaff(post, editor);
        WriteAccess.requireWritable(editor);
        Optional<WordFilterDecision> verdict = wordFilters.screen(request.content(), editor);
        if (request.reason() != null && !request.reason().isBlank()) {
            // The reason is printed under the message and cannot be held
            // apart from it: a match refuses the edit outright (S-84).
            wordFilters.refuseIfMatched(request.reason(), editor, MessageKey.of("el motivo de la edición"));
        }
        boolean hold = false;
        if (verdict.isPresent()) {
            if (verdict.get().action() == WordFilterAction.BLOCK) {
                throw new BadRequestException(WordFilterService.BLOCKED_MESSAGE);
            }
            if (!post.isQuarantined()) {
                if (isOpening(post)) {
                    throw new BadRequestException("Esa expresión requiere revisión del equipo y el mensaje que abre "
                            + "un hilo no puede retenerse sin cerrar la conversación: reformúlala, por favor.");
                }
                hold = true;
            }
        }
        editHistory.recordPreviousContent(post, editor, request.reason());
        post.setContent(request.content());
        if (hold) {
            holdEditedReply(post);
        }
        boolean support = safety.screenPost(post, post.getThread(), null);
        PostDto dto = toDto(post, editor);
        return support ? dto.withSupportOffered() : dto;
    }

    private boolean isOpening(Post post) {
        return openingPostIds(List.of(post.getThread().getId())).contains(post.getId());
    }

    /**
     * Takes an edited reply out of the public thread until the staff looks at
     * it: the counters it earned on publication are given back, so an approval
     * can hand them out again through the usual release path, and the
     * thread's activity stamp follows what the community can still read.
     */
    private void holdEditedReply(Post post) {
        ForumThread thread = post.getThread();
        post.setQuarantined(true);
        ForumUser author = post.getAuthor();
        author.setPostCount(Math.max(0, author.getPostCount() - 1));
        thread.setReplyCount(Math.max(0, thread.getReplyCount() - 1));
        syncLastPostAt(thread);
        audit.record(AuditActors.currentUsername().orElse(AuditActors.SYSTEM), "post_held_on_edit",
                "Mensaje " + post.getId() + " retenido tras una edición (filtro de palabras)");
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
     * Marks a message as deleted and keeps the counters of its author and its
     * thread straight. When it was the only visible message of the thread, the
     * thread goes with it. Callers authorize the removal themselves: the member
     * endpoint checks the authorship and the staff queue checks its own
     * permission.
     *
     * <p>Nothing leaves the database (ADR 0006). The message keeps its reactions,
     * its edit revisions and the reports filed against it; what changes is that
     * the visibility filter stops loading it, so it disappears from every listing,
     * from the search and from the thread —and the moderation queue renders the
     * reports that pointed at it as deleted content. The actor comes from the
     * security context, the same source that stamps every other write.</p>
     */
    @Transactional
    public void remove(Post post) {
        ForumThread thread = post.getThread();
        // The counters given back below are read-modify-write: message, thread
        // and author rows are locked (and re-read) before touching them (S-71).
        rowLocks.lock(post, thread, post.getAuthor());
        Long actor = AuditActors.currentOrNull();
        // The filter counts visible messages only, so a thread whose other
        // messages were already deleted goes with the last one left: no empty
        // thread survives in the index. A thread still waiting for its opening
        // admits no reply, so a rejected opening is always that last message.
        if (postRepository.countByThreadId(thread.getId()) <= 1) {
            deleteWholeThread(thread, post, actor);
        } else {
            deleteSinglePost(thread, post, actor);
        }
    }

    /**
     * Hides the thread that has just lost its only visible message, at one shared
     * instant for both rows. That instant is the mark a later restore looks for to
     * bring back exactly the message that left with the thread, and no other.
     *
     * <p>Reactions, bookmarks and watches are deliberately left alone: they hide
     * with the thread and come back if the thread does. Cleaning them up was only
     * ever needed because the thread row used to disappear, and V26 turned those
     * foreign keys into cascades for a case that no longer happens.</p>
     */
    private void deleteWholeThread(ForumThread thread, Post onlyPost, Long actor) {
        Instant moment = Instant.now();
        removeLikeCounters(onlyPost);
        clearBestAnswer(thread, onlyPost);
        uncount(onlyPost);
        onlyPost.markDeleted(actor, moment);
        thread.markDeleted(actor, moment);
        trail("Mensaje " + onlyPost.getId() + " borrado");
        trail("Hilo " + thread.getId() + " borrado al perder su último mensaje");
    }

    private void deleteSinglePost(ForumThread thread, Post post, Long actor) {
        removeLikeCounters(post);
        clearBestAnswer(thread, post);
        uncount(post);
        if (!post.isQuarantined()) {
            thread.setReplyCount(Math.max(0, thread.getReplyCount() - 1));
        }
        post.markDeleted(actor);
        syncLastPostAt(thread);
        trail("Mensaje " + post.getId() + " borrado");
    }

    /**
     * Realigns the activity stamp of a thread with its newest visible message,
     * after a message left it or came out of the quarantine. The stamp orders
     * the boards, names the latest reply of the index and drives the unread
     * markers, so it must follow what the community can actually read; with
     * nothing visible it falls back to the opening instant of the thread.
     */
    @Transactional
    public void syncLastPostAt(ForumThread thread) {
        thread.setLastPostAt(postRepository.findLatestVisibleInstant(thread.getId()).orElse(thread.getCreatedAt()));
    }

    /**
     * Writes the deletion into the security trail, so the console that already reads
     * it sees what left the board without knowing about the audit columns.
     */
    private void trail(String detail) {
        audit.record(AuditActors.currentUsername().orElse(AuditActors.SYSTEM), "record_deleted", detail);
    }

    /**
     * Takes the message out of the counter of its author. A message still in
     * the quarantine was never counted —neither for the profile nor for the
     * thread—, so rejecting it leaves the counters exactly where they were.
     */
    private static void uncount(Post post) {
        if (post.isQuarantined()) {
            return;
        }
        ForumUser author = post.getAuthor();
        author.setPostCount(Math.max(0, author.getPostCount() - 1));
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

    /** The author, or whoever holds {@code moderation.posts} (B-74). */
    private void requireAuthorOrStaff(Post post, ForumUser user) {
        authority.requireAuthorOrModerator(post.getAuthor(), user,
                "Solo el autor o el equipo de moderación pueden hacer esto.");
    }

    private ForumUser findViewer(String username) {
        if (username == null) {
            return null;
        }
        return userRepository.findByUsername(username).orElse(null);
    }

    /** Whether the viewer reads the thread with the quarantine in it: the staff, nobody else. */
    private static boolean seesEverything(ForumUser viewer) {
        return viewer != null && (viewer.isStaff() || viewer.isAdmin());
    }

    /**
     * The viewer's id for the visibility queries, or an id no account has for a
     * guest, so the "own quarantine" clause matches nothing.
     */
    private static Long viewerIdOrNobody(ForumUser viewer) {
        return viewer == null ? NOBODY : viewer.getId();
    }

    private ForumUser requireUser(String username) {
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
    }
}
