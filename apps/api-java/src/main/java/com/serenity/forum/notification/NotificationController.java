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
    private final StreamTickets streamTickets;

    public NotificationController(NotificationService notificationService, NotificationStreamService stream,
            StreamTickets streamTickets) {
        this.notificationService = notificationService;
        this.stream = stream;
        this.streamTickets = streamTickets;
    }

    /**
     * Handshake of the live channel: with the bearer session in the header,
     * the caller receives a single-use, seconds-lived ticket for the stream
     * URL — the session token never touches a query string again.
     */
    @PostMapping("/stream-ticket")
    public StreamTicketDto streamTicket(@AuthenticationPrincipal UserDetails principal) {
        return new StreamTicketDto(streamTickets.issue(principal.getUsername()));
    }

    /**
     * Live notification stream (SSE). Browsers cannot attach an Authorization
     * header to EventSource, so the stream opens with a throwaway ticket; the
     * replay of an already used —or stale— ticket is a plain 401.
     */
    @GetMapping(value = "/stream",
            produces = org.springframework.http.MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter stream(@RequestParam(required = false) String ticket) {
        String username = streamTickets.exchange(ticket)
                .orElseThrow(() -> new org.springframework.web.server.ResponseStatusException(
                        org.springframework.http.HttpStatus.UNAUTHORIZED,
                        "Ticket de canal no válido, caducado o ya usado."));
        return stream.subscribe(username);
    }

    /** The channel handshake payload. */
    public record StreamTicketDto(String ticket) {
    }

    /**
     * Lists the notifications of the logged-in member; {@code unread=true}
     * narrows the page to the ones not read yet.
     */
    @GetMapping
    public PageResponse<NotificationDto> list(@AuthenticationPrincipal UserDetails principal,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "10") int size,
            @RequestParam(defaultValue = "false") boolean unread) {
        return notificationService.list(principal.getUsername(), page, size, unread);
    }

    /** One notification of the logged-in member, even when its content was removed. */
    @GetMapping("/{id}")
    public NotificationDto detail(@PathVariable long id, @AuthenticationPrincipal UserDetails principal) {
        return notificationService.detail(id, principal.getUsername());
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
