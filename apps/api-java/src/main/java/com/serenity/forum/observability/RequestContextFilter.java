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
 * <p>The bean name is spelled out on purpose: the default one —the class name—
 * is {@code requestContextFilter}, which Spring Boot already registers for its
 * own {@code RequestContextFilter} (the one binding the request to the
 * thread), and the collision stops the context from starting.</p>
 */
@Component("requestCorrelationFilter")
public class RequestContextFilter extends OncePerRequestFilter {

    private static final Pattern SANE_ID = Pattern.compile("^[A-Za-z0-9-]{8,64}$");

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
            FilterChain chain) throws IOException, ServletException {
        String correlationId = acceptOrMint(request.getHeader(RequestContext.REQUEST_ID_HEADER));
        request.setAttribute(RequestContext.REQUEST_ID_ATTRIBUTE, correlationId);
        response.setHeader(RequestContext.REQUEST_ID_HEADER, correlationId);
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
