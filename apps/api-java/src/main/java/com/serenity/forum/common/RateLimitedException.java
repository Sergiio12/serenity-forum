package com.serenity.forum.common;

import org.springframework.http.HttpStatus;

import java.time.Duration;

/**
 * A request refused by one of the rate limits. Besides the sentence for the
 * person, it carries how long the window needs to free a slot, which the REST
 * handler sends as {@code Retry-After} so clients —and the SPA— can say «en
 * dos minutos» instead of «más tarde». {@link Duration#ZERO} means the limit
 * could not say (the header is then omitted).
 */
public class RateLimitedException extends ApiException {

    private final Duration retryAfter;

    public RateLimitedException(String message, Duration retryAfter) {
        super(HttpStatus.TOO_MANY_REQUESTS, message);
        this.retryAfter = retryAfter == null ? Duration.ZERO : retryAfter;
    }

    /** How long until the next attempt can succeed; zero when unknown. */
    public Duration getRetryAfter() {
        return retryAfter;
    }
}
