package com.serenity.forum.observability;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.slf4j.MDC;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Stamps every request with a correlation identifier: honours a sane
 * {@code X-Request-Id} sent by the client (so a whole journey can share one),
 * mints one otherwise, exposes it as a request attribute and response header
 * and leaves it in the MDC so every log line of the chain carries it.
 *
 * <p>No explicit bean name, and that is new. This class used to be called
 * {@code RequestContextFilter}, so its default bean name was
 * {@code requestContextFilter} —the same one Spring Boot registers for its own
 * {@code OrderedRequestContextFilter}, which binds the request to the thread—
 * and the collision stopped the context from starting. It had to carry a forced
 * name. Renaming the class removed the collision, so the forced name went with
 * it: a name that only exists to dodge a clash that no longer happens is noise.</p>
 */
@Component
public class CorrelationIdFilter extends OncePerRequestFilter {

    private static final Pattern SANE_ID = Pattern.compile("^[A-Za-z0-9-]{8,64}$");

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
            FilterChain chain) throws IOException, ServletException {
        String correlationId = acceptOrMint(request.getHeader(ObservabilityContext.REQUEST_ID_HEADER));
        request.setAttribute(ObservabilityContext.REQUEST_ID_ATTRIBUTE, correlationId);
        response.setHeader(ObservabilityContext.REQUEST_ID_HEADER, correlationId);
        MDC.put("rid", correlationId);
        try {
            chain.doFilter(request, response);
        } finally {
            MDC.remove("rid");
        }
    }

    /** A client-supplied identifier is honoured only when well-formed. */
    private String acceptOrMint(String candidate) {
        if (candidate != null && SANE_ID.matcher(candidate).matches()) {
            return candidate;
        }
        return UUID.randomUUID().toString();
    }
}
