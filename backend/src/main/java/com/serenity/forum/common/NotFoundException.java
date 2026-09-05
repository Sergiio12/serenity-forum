package com.serenity.forum.common;

import org.springframework.http.HttpStatus;

/**
 * Thrown when a requested resource does not exist (HTTP 404).
 */
public class NotFoundException extends ApiException {

    public NotFoundException(String message) {
        super(HttpStatus.NOT_FOUND, message);
    }

    public NotFoundException(String resource, Object id) {
        super(HttpStatus.NOT_FOUND, resource + " no encontrado: " + id);
    }
}
