package com.serenity.forum.openapi;

import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;
import java.util.Map;

/**
 * {@code GET /api/openapi.json}: the contract of this API, generated from
 * the running controllers on first request and kept for the life of the
 * process (the routes do not change while it runs). Public, like the
 * documentation it mirrors: the routes are already listed in docs/API.md
 * and a client generator needs the document before it has a session.
 */
@RestController
public class OpenApiController {

    private final OpenApiDocumentBuilder builder;
    private volatile Map<String, Object> document;

    public OpenApiController(OpenApiDocumentBuilder builder) {
        this.builder = builder;
    }

    @GetMapping(value = "/api/openapi.json", produces = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<Map<String, Object>> document() {
        Map<String, Object> built = document;
        if (built == null) {
            synchronized (this) {
                built = document;
                if (built == null) {
                    built = builder.build();
                    document = built;
                }
            }
        }
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(Duration.ofMinutes(5)).cachePublic())
                .body(built);
    }
}
