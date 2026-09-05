package com.serenity.forum.common;

import org.springframework.http.HttpStatus;

/**
 * Thrown when an operation conflicts with the current state, e.g. duplicate usernames (HTTP 409).
 */
public class ConflictException extends ApiException {

    public ConflictException(String message) {
        super(HttpStatus.CONFLICT, message);
    }
}
