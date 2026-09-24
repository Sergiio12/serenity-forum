package com.serenity.forum.thread;

import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The thread map, apart from the thread page so it is fetched only when
 * a reader unfolds it.
 */
@RestController
@RequestMapping("/api/threads")
public class ThreadSummaryController {

    private final ThreadSummaryService summaries;
    private final ThreadSurfaceRefs surfaceRefs;

    public ThreadSummaryController(ThreadSummaryService summaries, ThreadSurfaceRefs surfaceRefs) {
        this.summaries = summaries;
        this.surfaceRefs = surfaceRefs;
    }

    /**
     * Participants, size and most reacted messages of a thread. Public like
     * the thread itself; a hidden or still reviewed thread answers 404.
     */
    @GetMapping("/{id}/summary")
    public ThreadSummaryDto summary(@PathVariable("id") String ref, @AuthenticationPrincipal UserDetails principal) {
        return summaries.summarize(surfaceRefs.threadIdOf(ref), principal == null ? null : principal.getUsername());
    }
}
