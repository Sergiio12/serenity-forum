package com.serenity.forum.post;

/**
 * Where a message sits inside its thread, for permalinks.
 *
 * <p>A link to a message has to open the page that contains it, and the page
 * depends on the page size, on the viewer —a regular member does not see the
 * quarantine of others— and on the pinned messages that go first. None of that
 * is known to whoever holds the link, so the server answers it.
 *
 * @param threadId   identifier of the thread
 * @param threadKey  public key of the thread, what the client puts in URLs
 * @param postId     identifier of the message
 * @param postKey    public key of the message, what the anchor uses
 * @param page       zero-based page the message is on, at {@code pageSize}
 * @param pageSize   page size the answer was computed for
 * @param position   zero-based position of the message within the thread as this viewer sees it
 * @param quarantined whether the message is still held; only its author and the staff get here
 */
public record PostLocationDto(long threadId, String threadKey, long postId, String postKey, int page,
        int pageSize, long position, boolean quarantined) {
}
