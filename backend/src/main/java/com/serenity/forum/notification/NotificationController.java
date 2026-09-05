package com.serenity.forum.notification;

import com.serenity.forum.common.PageResponse;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Notification endpoints consumed by the header bell and the notifications page.
 */
@RestController
@RequestMapping("/api/notifications")
public class NotificationController {

    private final NotificationService notificationService;

    public NotificationController(NotificationService notificationService) {
        this.notificationService = notificationService;
    }

    /**
     * Lists the notifications of the logged-in member.
     */
    @GetMapping
    public PageResponse<NotificationDto> list(@AuthenticationPrincipal UserDetails principal,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "10") int size) {
        return notificationService.list(principal.getUsername(), page, size);
    }

    /**
     * Counts the unread notifications of the logged-in member.
     */
    @GetMapping("/unread-count")
    public UnreadCountDto unreadCount(@AuthenticationPrincipal UserDetails principal) {
        return new UnreadCountDto(notificationService.unreadCount(principal.getUsername()));
    }

    /**
     * Marks one notification as read.
     */
    @PostMapping("/{id}/read")
    public void markRead(@PathVariable long id, @AuthenticationPrincipal UserDetails principal) {
        notificationService.markRead(id, principal.getUsername());
    }

    /**
     * Marks every notification of the member as read.
     */
    @PostMapping("/read-all")
    @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
    public void markAllRead(@AuthenticationPrincipal UserDetails principal) {
        notificationService.markAllRead(principal.getUsername());
    }

    /**
     * Response of the unread counter.
     */
    public record UnreadCountDto(long count) {
    }
}
