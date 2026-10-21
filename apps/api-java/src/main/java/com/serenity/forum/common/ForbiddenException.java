package com.serenity.forum.common;

import org.springframework.http.HttpStatus;

/**
 * Thrown when the caller tries to perform an action without permission (HTTP 403).
 */
public class ForbiddenException extends ApiException {

    public ForbiddenException(String message) {
        super(HttpStatus.FORBIDDEN, message);
    }

    /** A message template with {@code {n}} placeholders and the values that fill them. */
    public ForbiddenException(String template, Object... args) {
        super(HttpStatus.FORBIDDEN, template, args);
    }
}
