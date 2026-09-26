package com.serenity.forum.observability;

import com.serenity.forum.security.ClientIp;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.web.context.request.RequestContextHolder;
import org.springframework.web.context.request.ServletRequestAttributes;

import java.util.Optional;

/**
 * The request-scoped facts every observability write wants: the correlation
 * identifier that {@link CorrelationIdFilter} stamps (and sends back as the
 * {@code X-Request-Id} header) and the client address. Everything degrades to
 * empty outside a request thread — seed data, maintenance tasks, tests.
 */
public final class ObservabilityContext {

    /** Request attribute carrying the correlation identifier. */
    public static final String REQUEST_ID_ATTRIBUTE = "serenity.requestId";

    /** Response header that mirrors the correlation identifier to clients. */
    public static final String REQUEST_ID_HEADER = "X-Request-Id";

    private ObservabilityContext() {
        // Utility class: no instances.
    }

    /** Correlation identifier of the current request, when any. */
    public static Optional<String> correlationId() {
        return currentRequest()
                .map(request -> request.getAttribute(REQUEST_ID_ATTRIBUTE))
                .filter(String.class::isInstance)
                .map(String.class::cast)
                .filter(value -> !value.isBlank());
    }

    /** Client address of the current request, as the proxy policy of {@code ClientIp} allows. */
    public static Optional<String> clientIp() {
        return currentRequest().map(ClientIp::of);
    }

    private static Optional<HttpServletRequest> currentRequest() {
        if (!(RequestContextHolder.getRequestAttributes() instanceof ServletRequestAttributes attributes)) {
            return Optional.empty();
        }
        return Optional.ofNullable(attributes.getRequest());
    }
}
