package com.serenity.forum.common;

import org.springframework.http.HttpStatus;

/**
 * Base class for domain exceptions that translate into an HTTP problem response.
 */
public abstract class ApiException extends RuntimeException {

    private final HttpStatus status;

    protected ApiException(HttpStatus status, String message) {
        super(message);
        this.status = status;
    }

    public HttpStatus getStatus() {
        return status;
    }
}
