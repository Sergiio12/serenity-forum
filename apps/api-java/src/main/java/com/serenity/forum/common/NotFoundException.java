package com.serenity.forum.common;

import java.util.Locale;

import org.springframework.http.HttpStatus;

import com.serenity.forum.common.i18n.MessageKey;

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
        super(HttpStatus.NOT_FOUND, isFeminine(resource) ? "{0} no encontrada: {1}" : "{0} no encontrado: {1}",
                MessageKey.of(resource), id);
    }

    private NotFoundException(String template, Object[] args) {
        super(HttpStatus.NOT_FOUND, template, args);
    }

    /**
     * A message template with {@code {n}} placeholders and the values that
     * fill them. A factory rather than a varargs constructor because
     * {@code new NotFoundException("Usuario", id)} must keep meaning
     * «resource + id».
     */
    public static NotFoundException of(String template, Object... args) {
        return new NotFoundException(template, args);
    }

    private static boolean isFeminine(String resource) {
        String head = resource.trim().split("\\s+")[0].toLowerCase(Locale.ROOT);
        return head.endsWith("a") || head.endsWith("ción") || head.endsWith("sión") || head.endsWith("dad");
    }
}
