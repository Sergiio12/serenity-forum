package com.serenity.forum.security;

import com.serenity.forum.common.RestExceptionHandler;
import com.serenity.forum.support.BaseIntegrationTest;
import jakarta.servlet.FilterChain;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.mock.http.MockHttpInputMessage;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicLong;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * S-23: a JSON body above the ceiling is refused with 413 before anything
 * parses it, whether its size is declared or it arrives chunked; a body
 * within the ceiling still reaches validation as before.
 */
class RequestBodyLimitTest extends BaseIntegrationTest {

    @Autowired
    private RequestBodyLimitFilter filter;
    @Autowired
    private RestExceptionHandler exceptionHandler;

    @Test
    void aDeclaredBodyAboveTheCeilingIsRefusedWithoutBeingRead() throws Exception {
        String body = "{\"identifier\":\"" + "x".repeat((int) filter.maxBytes()) + "\",\"password\":\"y\"}";

        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isPayloadTooLarge())
                .andExpect(header().string("Content-Type", containsString("application/problem+json")))
                .andExpect(jsonPath("$.title").value("Petición demasiado grande"))
                .andExpect(jsonPath("$.instance").value("/api/auth/login"));
    }

    @Test
    void aChunkedBodyIsCutAtTheSameCeiling() throws Exception {
        byte[] body = ("{\"identifier\":\"" + "x".repeat((int) filter.maxBytes()) + "\",\"password\":\"y\"}")
                .getBytes(StandardCharsets.UTF_8);
        // MockMvc reports the length of whatever content it holds; a chunked
        // request reports -1, which is what makes the filter count the stream.
        MockHttpServletRequest chunked = new MockHttpServletRequest("POST", "/api/auth/login") {
            @Override
            public long getContentLengthLong() {
                return -1;
            }
        };
        chunked.setContent(body);
        AtomicLong consumed = new AtomicLong();
        FilterChain readsEverything = (request, response) -> {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = request.getInputStream().read(buffer)) >= 0) {
                consumed.addAndGet(count);
            }
        };

        assertThatThrownBy(() -> filter.doFilter(chunked, new MockHttpServletResponse(), readsEverything))
                .isInstanceOf(RequestBodyLimitFilter.BodyTooLargeException.class);
        assertThat(consumed.get()).isLessThanOrEqualTo(filter.maxBytes() + 8192);
    }

    @Test
    void theCutChunkedBodyIsAnsweredAsTooLargeNotAsBadJson() {
        // The JSON converter wraps whatever the stream throws; the handler
        // must recognise the cut underneath and say 413, not "bad JSON".
        HttpMessageNotReadableException wrapped = new HttpMessageNotReadableException("cuerpo cortado",
                new java.io.UncheckedIOException(new RequestBodyLimitFilter.BodyTooLargeException(1)),
                new MockHttpInputMessage(new byte[0]));

        ProblemDetail problem = exceptionHandler.handleUnreadable(wrapped);

        assertThat(problem.getStatus()).isEqualTo(HttpStatus.PAYLOAD_TOO_LARGE.value());
        assertThat(exceptionHandler.handleUnreadable(new HttpMessageNotReadableException("roto",
                new MockHttpInputMessage(new byte[0]))).getStatus()).isEqualTo(HttpStatus.BAD_REQUEST.value());
    }

    @Test
    void aBodyWithinTheCeilingStillReachesValidation() throws Exception {
        String body = "{\"identifier\":\"" + "x".repeat(200) + "\",\"password\":\"y\"}";

        mockMvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest())
                .andExpect(content().string(containsString("120")));
    }
}
