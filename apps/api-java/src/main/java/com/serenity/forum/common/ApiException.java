package com.serenity.forum.common;

import org.springframework.http.HttpStatus;

import com.serenity.forum.common.i18n.Interpolation;

/**
 * Base class for domain exceptions that translate into an HTTP problem response.
 *
 * <p>The message is a Spanish template with positional placeholders
 * ({@code "Ya sigues a {0}."}) plus its arguments, kept apart so the handler
 * can answer in the language of the request (ADR 0027): the template is the
 * dictionary key, the arguments are filled in after the lookup.
 * {@link #getMessage()} is the Spanish rendering, so logs and tests read as
 * before.
 */
public abstract class ApiException extends RuntimeException {

    private static final Object[] NO_ARGS = new Object[0];

    private final HttpStatus status;
    private final String template;
    private final transient Object[] args;

    protected ApiException(HttpStatus status, String template, Object... args) {
        super(Interpolation.fill(template, args));
        this.status = status;
        this.template = template;
        this.args = args == null ? NO_ARGS : args.clone();
    }

    public HttpStatus getStatus() {
        return status;
    }

    /** The Spanish source text, with its {@code {n}} placeholders unfilled. */
    public String getTemplate() {
        return template;
    }

    /** The values of the placeholders, in order; a copy, the exception stays immutable. */
    public Object[] getArgs() {
        return args.clone();
    }

    /**
     * A stable machine-readable name for the problem (RFC 9457 {@code type}),
     * or {@code null} for the common case where the status says it all. Clients
     * branch on it; the text stays free to be translated or reworded.
     */
    public String getProblemType() {
        return null;
    }
}
