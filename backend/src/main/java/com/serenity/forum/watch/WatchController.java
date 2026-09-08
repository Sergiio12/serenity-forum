package com.serenity.forum.watch;

import com.serenity.forum.common.PageResponse;
import com.serenity.forum.user.ForumUser;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Watched-threads endpoints.
 */
@RestController
@RequestMapping("/api/watched")
public class WatchController {

    private final WatchService watchService;

    public WatchController(WatchService watchService) {
        this.watchService = watchService;
    }

    /**
     * Lists the threads watched by the caller with their unread flags.
     */
    @GetMapping
    public PageResponse<WatchedThreadDto> watched(@AuthenticationPrincipal UserDetails principal,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "15") int size) {
        ForumUser user = watchService.requireUser(principal.getUsername());
        return watchService.listWatched(user, page, size);
    }
}
