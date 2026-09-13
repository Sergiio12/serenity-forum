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
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

/**
 * Notification endpoints consumed by the header bell and the notifications page.
 */
@RestController
@RequestMapping("/api/notifications")
public class NotificationController {

    private final NotificationService notificationService;
    private final NotificationStreamService stream;
    private final com.serenity.forum.auth.JwtService jwtService;
    private final com.serenity.forum.user.UserRepository userRepository;

    public NotificationController(NotificationService notificationService, NotificationStreamService stream,
            com.serenity.forum.auth.JwtService jwtService, com.serenity.forum.user.UserRepository userRepository) {
        this.notificationService = notificationService;
        this.stream = stream;
        this.jwtService = jwtService;
        this.userRepository = userRepository;
    }

    /**
     * Live notification stream (SSE). Browsers cannot attach an Authorization
     * header to EventSource, so the session token may arrive as a query
     * parameter on this endpoint only; it is validated exactly like the
     * header token (signature, expiry and token version).
     */
    @GetMapping(value = "/stream",
            produces = org.springframework.http.MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter stream(@RequestParam(required = false) String token) {
        String username = jwtService.parseClaims(token == null ? "" : token)
                .flatMap(claims -> userRepository.findByUsername(claims.username())
                        .filter(user -> !user.isDeleted())
                        .filter(user -> user.getTokenVersion() == claims.tokenVersion())
                        .map(user -> user.getUsername()))
                .orElseThrow(() -> new org.springframework.web.server.ResponseStatusException(
                        org.springframework.http.HttpStatus.UNAUTHORIZED, "Sesión no válida para el canal en vivo."));
        return stream.subscribe(username);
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
     * Deletes one notification of the member.
     */
    @org.springframework.web.bind.annotation.DeleteMapping("/{id}")
    @ResponseStatus(org.springframework.http.HttpStatus.NO_CONTENT)
    public void delete(@PathVariable long id, @AuthenticationPrincipal UserDetails principal) {
        notificationService.delete(id, principal.getUsername());
    }

    /**
     * Response of the unread counter.
     */
    public record UnreadCountDto(long count) {
    }
}
