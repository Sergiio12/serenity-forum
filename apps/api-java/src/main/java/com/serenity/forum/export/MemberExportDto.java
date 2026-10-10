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
        Section<ExportedMoodEntry> moodEntries, Section<ExportedBookmark> bookmarks, Section<String> following,
        Activity activity) {

    /** Version of this document's shape, so a reader can tell editions apart. */
    public static final String FORMAT = "serenity-member-export/2";

    /**
     * Edition 2 (ADR 0013, second round): everything else the member did,
     * beyond what they wrote. Each list is a capped {@link Section} like the
     * rest of the document. Security rows (sign-in addresses, push endpoints)
     * stay out on purpose, as the first edition decided.
     */
    public record Activity(Section<ExportedWatch> watchedThreads, Section<String> watchedTags,
            Section<String> ignoredMembers, Section<ExportedPollVote> pollVotes,
            Section<ExportedReaction> reactions, Section<ExportedThanks> thanks, Section<ExportedAppeal> appeals,
            Section<ExportedReport> reportsFiled, Section<ExportedTrophy> trophies) {
    }

    /** A thread the member follows and when they last read it. */
    public record ExportedWatch(String threadPublicKey, String threadTitle, Instant since, Instant lastReadAt) {
    }

    /** A vote in a poll: only the member can see their own choice. */
    public record ExportedPollVote(String threadPublicKey, String question, String option, Instant votedAt) {
    }

    /** A reaction the member gave to a reply. */
    public record ExportedReaction(String postPublicKey, String threadTitle, String type, Instant createdAt) {
    }

    /** A «gracias» the member gave to a reply. */
    public record ExportedThanks(String postPublicKey, String threadTitle, Instant createdAt) {
    }

    /** An appeal the member wrote against a sanction; the team's notes stay with the team. */
    public record ExportedAppeal(String message, String status, Instant createdAt, Instant resolvedAt) {
    }

    /** A report the member filed; the handling notes belong to the moderation record. */
    public record ExportedReport(String category, String reason, String status, Instant createdAt) {
    }

    /** A trophy the member earned. */
    public record ExportedTrophy(String code, String title, Instant awardedAt) {
    }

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
