package com.serenity.forum.security;

import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;
import java.time.Duration;

/**
 * Marks a handler that needs credentials proven recently (S-56, ADR 0044):
 * the session alone is not enough. A stolen or forgotten-open session can
 * read the console, but cannot hand out permissions, change roles, reset a
 * second factor, erase an account or reopen the forum unless the person
 * behind it types the password —or touches the passkey— again within
 * {@link #WINDOW}. The gate is {@link StepUpInterceptor}; the proof is the
 * {@code iat} of the token, renewed by {@code POST /api/auth/reauth}.
 */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
public @interface StepUp {

    /** How long a proof of credentials covers a sensitive action. */
    Duration WINDOW = Duration.ofMinutes(10);

    /** Request attribute with the {@code Instant} the token was issued. */
    String ISSUED_AT_ATTRIBUTE = "serenity.session.issuedAt";

    /** Request attribute with whether the token is a ~30-day one. */
    String REMEMBERED_ATTRIBUTE = "serenity.session.remembered";
}
