package com.serenity.forum.auth;

/**
 * Answer to a change-of-address request: {@code pending} when a link went to
 * the new mailbox and the account keeps the old address until it is opened;
 * {@code false} when the forum has no outbound mail and the change applied
 * at once. {@code email} is the masked address the account has right now.
 */
public record EmailChangeResponse(boolean pending, String email) {
}
