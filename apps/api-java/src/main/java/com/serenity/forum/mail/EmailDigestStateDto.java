package com.serenity.forum.mail;

import java.time.Instant;

/**
 * What Settings shows about the digest.
 *
 * @param available  whether the installation can send mail at all; false hides the section
 * @param status     {@code off}, {@code pending} (confirmation mail sent, link not yet used) or {@code active}
 * @param email      the address the mail goes to, masked ({@code n***@example.org}); null when off
 * @param lastSentAt when the last digest left; null until the first one
 */
public record EmailDigestStateDto(boolean available, String status, String email, Instant lastSentAt) {
}
