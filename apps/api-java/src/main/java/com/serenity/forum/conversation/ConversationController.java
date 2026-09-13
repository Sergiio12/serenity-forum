package com.serenity.forum.conversation;

import com.serenity.forum.common.PageResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Private conversation endpoints: inbox, reading, replying and membership actions.
 */
@RestController
@RequestMapping("/api/conversations")
public class ConversationController {

    private final ConversationService conversationService;

    public ConversationController(ConversationService conversationService) {
        this.conversationService = conversationService;
    }

    /**
     * Lists the inbox of the logged-in member.
     */
    @GetMapping
    public PageResponse<ConversationSummaryDto> inbox(@AuthenticationPrincipal UserDetails principal,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return conversationService.list(principal.getUsername(), page, size);
    }

    /**
     * Counts the unread private messages of the logged-in member.
     */
    @GetMapping("/unread-count")
    public UnreadCountDto unreadCount(@AuthenticationPrincipal UserDetails principal) {
        return new UnreadCountDto(conversationService.unreadCount(principal.getUsername()));
    }

    /**
     * Starts a conversation with the given recipients.
     */
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ConversationDetailDto create(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody CreateConversationRequest request) {
        return conversationService.create(principal.getUsername(), request);
    }

    /**
     * Reads a conversation with its full history. Participants only.
     */
    @GetMapping("/{id}")
    public ConversationDetailDto detail(@AuthenticationPrincipal UserDetails principal, @PathVariable long id) {
        return conversationService.detail(principal.getUsername(), id);
    }

    /**
     * Replies inside a conversation.
     */
    @PostMapping("/{id}/messages")
    public ConversationMessageDto reply(@AuthenticationPrincipal UserDetails principal, @PathVariable long id,
            @Valid @RequestBody ConversationMessageRequest request) {
        return conversationService.reply(principal.getUsername(), id, request);
    }

    /**
     * Marks a conversation as read.
     */
    @PostMapping("/{id}/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void markRead(@AuthenticationPrincipal UserDetails principal, @PathVariable long id) {
        conversationService.markRead(principal.getUsername(), id);
    }

    /**
     * Leaves a conversation.
     */
    @PostMapping("/{id}/leave")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void leave(@AuthenticationPrincipal UserDetails principal, @PathVariable long id) {
        conversationService.leave(principal.getUsername(), id);
    }

    /**
     * Counter payload for the inbox badge.
     */
    public record UnreadCountDto(long count) {
    }
}
