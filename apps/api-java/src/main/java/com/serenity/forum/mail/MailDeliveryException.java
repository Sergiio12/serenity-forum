package com.serenity.forum.mail;

/**
 * The relay refused or could not be reached. Callers decide whether that is
 * worth a 503 (a confirmation the member is waiting for) or a log line (one
 * recipient of a scheduled run).
 */
public class MailDeliveryException extends RuntimeException {

    public MailDeliveryException(String message, Throwable cause) {
        super(message, cause);
    }
}
