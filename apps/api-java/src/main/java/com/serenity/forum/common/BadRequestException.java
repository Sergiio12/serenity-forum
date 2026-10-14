package com.serenity.forum.common;

import org.springframework.http.HttpStatus;

/**
 * Thrown when a request is syntactically valid but semantically incorrect (HTTP 400).
 */
public class BadRequestException extends ApiException {

    public BadRequestException(String message) {
        super(HttpStatus.BAD_REQUEST, message);
    }

    /** A message template with {@code {n}} placeholders and the values that fill them. */
    public BadRequestException(String template, Object... args) {
        super(HttpStatus.BAD_REQUEST, template, args);
    }
}
