package com.serenity.forum.common;

import java.io.IOException;
import java.net.URI;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;

import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;

import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.servlet.http.HttpServletResponse;

/**
 * Writes RFC 7807 problem documents from outside the MVC handlers —the security
 * filters and the authentication entry points— so that they serialize exactly
 * like the ones {@link RestExceptionHandler} produces.
 *
 * <p>Those paths used to concatenate JSON by hand. The cost was threefold: the
 * API answered with two different problem shapes ({@code title} carried the
 * numeric status in one and the reason phrase in the other, and {@code type} and
 * {@code instance} only existed in one), the document broke as soon as a detail
 * or a path carried a quote, and every new filter reinvented the body. One
 * implementation, Jackson doing the escaping.
 */
public final class ProblemResponses {

    private ProblemResponses() {
        // Utility class: no instances.
    }

    /**
     * Writes the problem document and sets the status of the response.
     *
     * @param mapper the application's mapper, so the document follows whatever
     *               serialization rules the API has configured
     * @param title  a specific title, or {@code null} to use the reason phrase
     *               of the status ("Unauthorized", "Forbidden")
     * @param path   request path, published as {@code instance}
     */
    public static void write(ObjectMapper mapper, HttpServletResponse response, int status, String title,
            String detail, String path) throws IOException {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatusCode.valueOf(status), detail);
        if (title != null) {
            problem.setTitle(title);
        }
        URI instance = asInstance(path);
        if (instance != null) {
            problem.setInstance(instance);
        }
        response.setStatus(status);
        response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        mapper.writeValue(response.getOutputStream(), problem);
    }

    /**
     * Turns a request path into the {@code instance} member. The multi-argument
     * constructor quotes whatever is illegal in a URI, so a crafted path cannot
     * break the document; if it still cannot be represented, the member is left
     * out instead of failing the response.
     */
    private static URI asInstance(String path) {
        if (path == null || path.isBlank()) {
            return null;
        }
        try {
            return new URI(null, path, null);
        } catch (URISyntaxException ex) {
            return null;
        }
    }
}
