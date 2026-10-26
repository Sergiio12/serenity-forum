package com.serenity.forum.export;

import com.serenity.forum.bookmark.Bookmark;
import com.serenity.forum.bookmark.BookmarkRepository;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.conversation.ConversationMessage;
import com.serenity.forum.conversation.ConversationMessageRepository;
import com.serenity.forum.mood.MoodEntry;
import com.serenity.forum.mood.MoodEntryRepository;
import com.serenity.forum.post.Post;
import com.serenity.forum.post.PostRepository;
import com.serenity.forum.profilepost.ProfilePost;
import com.serenity.forum.profilepost.ProfilePostComment;
import com.serenity.forum.profilepost.WallStores;
import com.serenity.forum.security.PostingRateGuard.FloodingException;
import com.serenity.forum.security.RateLimiter;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.thread.ForumThreadRepository;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.SettingsService;
import com.serenity.forum.user.UserFollow;
import com.serenity.forum.user.UserFollowRepository;
import com.serenity.forum.user.UserRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.function.Function;

/**
 * Builds the data export of a member (ADR 0013): the right to take one's
 * own data elsewhere, answered by the board itself instead of by hand.
 *
 * <p>Each section reads one query with a ceiling of {@link #SECTION_CAP}
 * rows and marks itself truncated past it; a member with more than that in
 * one section gets the bulk here and asks the administration for the tail.
 * The ceiling is what keeps a single request from pulling a whole history
 * of the database into memory.</p>
 */
@Service
public class MemberExportService {

    /** Rows per section before the export marks itself truncated. */
    static final int SECTION_CAP = 5000;

    /** Exports allowed per member and day: the file does not change by the minute. */
    static final int EXPORTS_PER_DAY = 3;

    private static final Duration DAY = Duration.ofDays(1);

    private final UserRepository users;
    private final SettingsService settings;
    private final ForumThreadRepository threads;
    private final PostRepository posts;
    private final WallStores wall;
    private final ConversationMessageRepository messages;
    private final MoodEntryRepository moods;
    private final BookmarkRepository bookmarks;
    private final UserFollowRepository follows;
    private final RateLimiter limiter;
    private final ExportNotice notice;
    private final MemberActivityExporter activity;

    @SuppressWarnings("checkstyle:ParameterNumber")
    public MemberExportService(UserRepository users, SettingsService settings, ForumThreadRepository threads,
            PostRepository posts, WallStores wall, ConversationMessageRepository messages,
            MoodEntryRepository moods, BookmarkRepository bookmarks, UserFollowRepository follows,
            RateLimiter limiter, ExportNotice notice, MemberActivityExporter activity) {
        this.users = users;
        this.settings = settings;
        this.threads = threads;
        this.posts = posts;
        this.wall = wall;
        this.messages = messages;
        this.moods = moods;
        this.bookmarks = bookmarks;
        this.follows = follows;
        this.limiter = limiter;
        this.notice = notice;
        this.activity = activity;
    }

    /**
     * The export of the signed-in member. Rate limited per account and
     * written to the security trail: a download of everything somebody wrote
     * is exactly the kind of event an account owner wants to be able to see.
     *
     * <p>Not a read-only transaction: the notice at the end inserts a
     * notification in this same transaction, and PostgreSQL —unlike H2—
     * refuses any write inside one marked read-only (S-67: every export
     * answered 500 on the production engine).</p>
     */
    @Transactional
    public MemberExportDto export(String username) {
        String key = "export|" + username;
        if (!limiter.tryAcquire(key, EXPORTS_PER_DAY, DAY)) {
            throw new FloodingException("Ya has descargado tus datos varias veces hoy. Vuelve a intentarlo mañana.",
                    limiter.retryAfter(key));
        }
        ForumUser member = users.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        Long id = member.getId();
        // One row past the cap tells truncation apart from an exact fit.
        Pageable cap = PageRequest.of(0, SECTION_CAP + 1);
        MemberExportDto export = new MemberExportDto(Instant.now(), MemberExportDto.FORMAT, profileOf(member),
                settings.snapshotOf(username),
                section(threads.findAllByAuthorForExport(id, cap), MemberExportService::toDto),
                section(posts.findAllByAuthorForExport(id, cap), MemberExportService::toDto),
                section(wall.posts().findAllByAuthorForExport(id, cap), MemberExportService::toDto),
                section(wall.comments().findAllByAuthorForExport(id, cap), MemberExportService::toDto),
                section(messages.findAllByAuthorForExport(id, cap), MemberExportService::toDto),
                section(moods.findByUserIdOrderByEntryDateAsc(id, cap), MemberExportService::toDto),
                section(bookmarks.findVisibleByUserId(id, cap).getContent(), MemberExportService::toDto),
                section(follows.findByFollowerIdOrderByCreatedAtDesc(id), (UserFollow follow) -> follow
                        .getFollowed().getUsername()),
                activity.of(member, cap));
        notice.tell(member);
        return export;
    }

    private static <E, T> MemberExportDto.Section<T> section(List<E> rows, Function<E, T> mapper) {
        return MemberActivityExporter.section(rows, mapper);
    }

    private static MemberExportDto.Profile profileOf(ForumUser member) {
        return new MemberExportDto.Profile(member.getUsername(), member.getEmail(), member.getRole().name(),
                member.getBio(), member.getLocation(), member.getSignature(), member.getBirthDate(),
                member.getGender(), member.getCreatedAt(), member.getPostCount(), member.getLikesReceived(),
                member.getTrophyPoints(), member.getTotpSecret() != null, member.getAvatarKey() != null);
    }

    private static MemberExportDto.ExportedThread toDto(ForumThread thread) {
        return new MemberExportDto.ExportedThread(thread.getPublicKey(), thread.getTitle(),
                thread.getCategory().getName(), thread.getCreatedAt(), thread.isDeleted(), thread.isAwaitingReview());
    }

    private static MemberExportDto.ExportedPost toDto(Post post) {
        return new MemberExportDto.ExportedPost(post.getPublicKey(), post.getThread().getPublicKey(),
                post.getThread().getTitle(), post.getContent(), post.getCreatedAt(), post.getUpdatedAt(),
                post.getEditCount(), post.isSensitiveContent(), post.isQuarantined());
    }

    private static MemberExportDto.ExportedWallPost toDto(ProfilePost post) {
        return new MemberExportDto.ExportedWallPost(post.getPublicKey(), post.getOwner().getUsername(),
                post.getBody(), post.getCreatedAt());
    }

    private static MemberExportDto.ExportedWallComment toDto(ProfilePostComment comment) {
        return new MemberExportDto.ExportedWallComment(comment.getPublicKey(),
                comment.getPost().getOwner().getUsername(), comment.getBody(), comment.getCreatedAt());
    }

    private static MemberExportDto.ExportedPrivateMessage toDto(ConversationMessage message) {
        return new MemberExportDto.ExportedPrivateMessage(message.getConversation().getPublicKey(),
                message.getConversation().getTitle(), message.getBody(), message.getCreatedAt());
    }

    private static MemberExportDto.ExportedMoodEntry toDto(MoodEntry entry) {
        return new MemberExportDto.ExportedMoodEntry(entry.getEntryDate(), entry.getMood(), entry.getNote());
    }

    private static MemberExportDto.ExportedBookmark toDto(Bookmark bookmark) {
        return new MemberExportDto.ExportedBookmark(bookmark.getThread().getPublicKey(),
                bookmark.getThread().getTitle(), bookmark.getCreatedAt());
    }
}
