package com.serenity.forum.common;

import java.util.Locale;

import org.springframework.http.HttpStatus;

/**
 * Thrown when a requested resource does not exist (HTTP 404).
 */
public class NotFoundException extends ApiException {

    public NotFoundException(String message) {
        super(HttpStatus.NOT_FOUND, message);
    }

    /**
     * Builds «{resource} no encontrado: {id}» agreeing the participle with the
     * noun. The detail reaches the screen as written, so «Etiqueta no
     * encontrado» is not acceptable; the rule reads the first word of the
     * resource name (Spanish nouns in -a, -ción, -sión and -dad are feminine).
     */
    public NotFoundException(String resource, Object id) {
        super(HttpStatus.NOT_FOUND, resource + (isFeminine(resource) ? " no encontrada: " : " no encontrado: ") + id);
    }

    private static boolean isFeminine(String resource) {
        String head = resource.trim().split("\\s+")[0].toLowerCase(Locale.ROOT);
        return head.endsWith("a") || head.endsWith("ción") || head.endsWith("sión") || head.endsWith("dad");
    }
}
