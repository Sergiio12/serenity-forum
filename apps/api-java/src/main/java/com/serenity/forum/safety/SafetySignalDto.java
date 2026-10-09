package com.serenity.forum.safety;

import com.serenity.forum.user.MemberCardDto;

import java.time.Instant;
import java.util.List;

/**
 * One entry of the safety queue as the team sees it. The excerpt is read from
 * the live content when the queue is rendered; it is {@code null} and
 * {@code contentDeleted} is true when the message is gone.
 *
 * @param threadKey    public key of the thread the message lives in, to build the link
 * @param postKey      public key of the message, for the permalink
 * @param matchedTerms the lexicon entries that fired (empty for member reports)
 * @param assessedBy   who produced the verdict ({@code lexicon}, a classifier id, or {@code null} for member reports)
 * @param assessmentNote what the assessor wants the reviewer to know, when it had something to say
 */
public record SafetySignalDto(String key, MemberCardDto member, SafetySignalSource source, SafetySeverity severity,
        SafetyContentType contentType, Long threadId, String threadKey, String threadTitle, Long postId,
        String postKey, Long profilePostId, Long profileCommentId, String profileOwnerUsername, String excerpt,
        boolean contentDeleted, List<String> matchedTerms, String reporterUsername, String reporterNote,
        String assessedBy, String assessmentNote, SafetySignalStatus status, SafetyOutcome outcome, String reviewNote,
        String reviewedByUsername,
        Instant reviewedAt, Instant createdAt) {
}
