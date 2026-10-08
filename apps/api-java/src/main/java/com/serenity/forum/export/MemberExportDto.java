package com.serenity.forum.export;

import com.serenity.forum.user.UserSettingsDto;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;

/**
 * Everything a member gave the board, in a shape they can read and take
 * elsewhere. Each section is capped; {@code truncated} says so when the cap
 * was hit, and the member can ask the administration for the rest.
 *
 * <p>Not here, on purpose: what other people wrote (replies, the other half
 * of a private conversation), what the team wrote about the member (notes,
 * sanctions' internals, safety signals) and anything derived for operation
 * (login addresses, token versions). Those are other people's data or
 * records the administration answers for on request (ADR 0013).</p>
 */
public record MemberExportDto(Instant exportedAt, String format, Profile profile, UserSettingsDto settings,
        Section<ExportedThread> threads, Section<ExportedPost> posts, Section<ExportedWallPost> wallPosts,
        Section<ExportedWallComment> wallComments, Section<ExportedPrivateMessage> privateMessages,
        Section<ExportedMoodEntry> moodEntries, Section<ExportedBookmark> bookmarks, Section<String> following) {

    /** Version of this document's shape, so a reader can tell editions apart. */
    public static final String FORMAT = "serenity-member-export/1";

    /** The account as the member sees it, email included. */
    public record Profile(String username, String email, String role, String bio, String location,
            String signature, LocalDate birthDate, String gender, Instant memberSince, long postCount,
            long likesReceived, int trophyPoints, boolean totpEnabled, boolean hasAvatar) {
    }

    /** A capped list: {@code truncated} is true when more rows existed than fit. */
    public record Section<T>(List<T> items, int count, boolean truncated) {
    }

    /** A thread the member opened, even when it was later closed or removed. */
    public record ExportedThread(String publicKey, String title, String category, Instant createdAt,
            boolean deleted, boolean awaitingReview) {
    }

    /** A reply the member wrote, including the ones held in quarantine. */
    public record ExportedPost(String publicKey, String threadPublicKey, String threadTitle, String content,
            Instant createdAt, Instant updatedAt, int editCount, boolean sensitiveContent, boolean quarantined) {
    }

    /** A message the member left on a profile wall (own or someone else's). */
    public record ExportedWallPost(String publicKey, String wallOf, String body, Instant createdAt) {
    }

    /** A comment the member wrote under a wall message. */
    public record ExportedWallComment(String publicKey, String wallOf, String body, Instant createdAt) {
    }

    /** A private message the member sent; the other side's words stay out. */
    public record ExportedPrivateMessage(String conversationPublicKey, String conversationTitle, String body,
            Instant createdAt) {
    }

    /** One day of the mood diary. */
    public record ExportedMoodEntry(LocalDate date, int mood, String note) {
    }

    /** A thread the member saved for later. */
    public record ExportedBookmark(String threadPublicKey, String threadTitle, Instant createdAt) {
    }
}
