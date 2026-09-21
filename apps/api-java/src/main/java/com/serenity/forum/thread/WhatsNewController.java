package com.serenity.forum.thread;

import com.serenity.forum.common.PageResponse;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * "What's new" feed endpoints, the equivalent of XenForo's new-posts page.
 */
@RestController
@RequestMapping("/api/whats-new")
public class WhatsNewController {

    private final ThreadService threadService;

    public WhatsNewController(ThreadService threadService) {
        this.threadService = threadService;
    }

    /**
     * Lists the latest messages across every board, as the viewer sees them.
     */
    @GetMapping
    public PageResponse<FeedItemDto> feed(@AuthenticationPrincipal UserDetails principal,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "15") int size) {
        String viewer = principal == null ? null : principal.getUsername();
        return threadService.whatsNew(page, size, viewer);
    }
}
