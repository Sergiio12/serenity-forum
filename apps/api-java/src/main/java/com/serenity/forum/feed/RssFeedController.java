package com.serenity.forum.feed;

import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Feed endpoints: the public RSS of the latest forum activity.
 */
@RestController
public class RssFeedController {

    private final RssFeedService feed;

    public RssFeedController(RssFeedService feed) {
        this.feed = feed;
    }

    /**
     * The RSS 2.0 document with the most recently active threads.
     */
    @GetMapping(value = "/api/feed/rss.xml", produces = "application/rss+xml;charset=UTF-8")
    public ResponseEntity<String> rss() {
        return ResponseEntity.ok().contentType(MediaType.parseMediaType("application/rss+xml;charset=UTF-8"))
                .header(HttpHeaders.VARY, HttpHeaders.ACCEPT_LANGUAGE)
                .body(feed.render());
    }
}
