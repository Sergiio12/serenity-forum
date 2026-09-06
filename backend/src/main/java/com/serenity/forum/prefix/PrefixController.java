package com.serenity.forum.prefix;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Prefix endpoints: the public catalog used by the thread editors.
 */
@RestController
@RequestMapping("/api/prefixes")
public class PrefixController {

    private final ThreadPrefixService prefixes;

    public PrefixController(ThreadPrefixService prefixes) {
        this.prefixes = prefixes;
    }

    /**
     * The whole prefix catalog in display order.
     */
    @GetMapping
    public List<PrefixDto> list() {
        return prefixes.list();
    }
}
