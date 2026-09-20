package com.serenity.forum.observability;

import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import java.io.IOException;

/**
 * Times every request and hands the outcome to {@link TechMetricCollector}.
 *
 * <p>It runs before everything else on purpose, so the measurement includes the
 * security chain rather than only the controller. Measuring from inside the
 * dispatcher would report a healthy duration for a request that spent its whole
 * budget being rejected, which is the case worth seeing.
 *
 * <p>Only the duration and the status leave this class. The path does not: a
 * series named after a path would create one per thread, per post and per user,
 * and the audit store would grow with the forum instead of with the traffic. The
 * path already travels with incidents, which is where a specific request belongs.
 *
 * <p>The measurement is taken in a {@code finally} block, so a request that ends
 * in an exception is still counted —and counted as the 500 it becomes— rather
 * than disappearing from the numbers.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 10)
public class RequestMetricsFilter extends OncePerRequestFilter {

    private final TechMetricCollector collector;

    public RequestMetricsFilter(TechMetricCollector collector) {
        this.collector = collector;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response,
            FilterChain chain) throws ServletException, IOException {
        long started = System.nanoTime();
        try {
            chain.doFilter(request, response);
        } finally {
            collector.record(response.getStatus(), System.nanoTime() - started);
        }
    }
}
