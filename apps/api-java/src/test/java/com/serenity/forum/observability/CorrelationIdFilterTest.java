package com.serenity.forum.observability;

import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Request correlation: a well-formed inbound identifier is honoured, junk is
 * not trusted, the request attribute and the response header agree, and the
 * MDC is clean when the chain ends.
 */
class CorrelationIdFilterTest {

    private static final Pattern UUID_SHAPE = Pattern
            .compile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$");

    private final CorrelationIdFilter filter = new CorrelationIdFilter();

    private String run(MockHttpServletRequest request, MockHttpServletResponse response) throws Exception {
        AtomicReference<String> seenInChain = new AtomicReference<>();
        AtomicReference<String> ridInMdc = new AtomicReference<>();
        filter.doFilter(request, response, (req, res) -> {
            seenInChain.set((String) req.getAttribute(ObservabilityContext.REQUEST_ID_ATTRIBUTE));
            ridInMdc.set(MDC.get("rid"));
        });
        assertThat(seenInChain.get()).isNotBlank();
        assertThat(ridInMdc.get()).isEqualTo(seenInChain.get());
        assertThat(MDC.get("rid")).isNull();
        assertThat(response.getHeader(ObservabilityContext.REQUEST_ID_HEADER)).isEqualTo(seenInChain.get());
        return seenInChain.get();
    }

    @Test
    void mintsAUuidWhenTheClientSaysNothing() throws Exception {
        String rid = run(new MockHttpServletRequest("GET", "/api/threads"), new MockHttpServletResponse());
        assertThat(rid).matches(UUID_SHAPE);
    }

    @Test
    void honoursAWellFormedInboundIdentifier() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/threads");
        request.addHeader(ObservabilityContext.REQUEST_ID_HEADER, "viaje-ABC123-def456");
        String rid = run(request, new MockHttpServletResponse());
        assertThat(rid).isEqualTo("viaje-ABC123-def456");
    }

    @Test
    void distrustsMalformedInboundIdentifiers() throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/threads");
        request.addHeader(ObservabilityContext.REQUEST_ID_HEADER, "../../etc/passwd");
        String rid = run(request, new MockHttpServletResponse());
        assertThat(rid).matches(UUID_SHAPE);
    }
}
