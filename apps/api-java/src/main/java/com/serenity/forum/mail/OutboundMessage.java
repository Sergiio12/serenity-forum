package com.serenity.forum.mail;

/**
 * One plain-text message. No HTML, no attachments, no tracking: the digest is
 * a list of titles and links, and a text body is both the safest thing to send
 * to a mailbox and the easiest to read in any client.
 *
 * @param to             the recipient address
 * @param subject        the subject line
 * @param text           the UTF-8 body
 * @param unsubscribeUrl the one-click unsubscribe link, also sent as {@code List-Unsubscribe};
 *                       {@code null} for messages that are not a subscription (the confirmation)
 */
public record OutboundMessage(String to, String subject, String text, String unsubscribeUrl) {
}
