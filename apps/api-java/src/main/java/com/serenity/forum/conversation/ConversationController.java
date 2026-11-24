package com.serenity.forum.conversation;

import com.serenity.forum.security.PostingRateGuard;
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
    private final ConversationRefs conversationRefs;
    private final PostingRateGuard flood;

    public ConversationController(ConversationService conversationService, ConversationRefs conversationRefs,
            PostingRateGuard flood) {
        this.conversationService = conversationService;
        this.conversationRefs = conversationRefs;
        this.flood = flood;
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
        flood.checkConversation(principal.getUsername());
        flood.checkMessage(principal.getUsername());
        return conversationService.create(principal.getUsername(), request);
    }

    /**
     * Reads a conversation with its full history. Participants only.
     */
    @GetMapping("/{id}")
    public ConversationDetailDto detail(@AuthenticationPrincipal UserDetails principal,
            @PathVariable("id") String ref) {
        return conversationService.detail(principal.getUsername(), conversationRefs.idOf(ref));
    }

    /**
     * Reads older messages before the oldest visible message, participants only.
     */
    @GetMapping("/{id}/messages")
    public ConversationHistoryDto olderMessages(@AuthenticationPrincipal UserDetails principal,
            @PathVariable("id") String ref, @RequestParam long before, @RequestParam(defaultValue = "50") int size) {
        return conversationService.olderMessages(principal.getUsername(), conversationRefs.idOf(ref), before, size);
    }

    /**
     * Replies inside a conversation.
     */
    @PostMapping("/{id}/messages")
    public ConversationMessageDto reply(@AuthenticationPrincipal UserDetails principal,
            @PathVariable("id") String ref, @Valid @RequestBody ConversationMessageRequest request) {
        flood.checkMessage(principal.getUsername());
        return conversationService.reply(principal.getUsername(), conversationRefs.idOf(ref), request);
    }

    /**
     * Marks a conversation as read.
     */
    @PostMapping("/{id}/read")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void markRead(@AuthenticationPrincipal UserDetails principal, @PathVariable("id") String ref) {
        conversationService.markRead(principal.getUsername(), conversationRefs.idOf(ref));
    }

    /**
     * Leaves a conversation.
     */
    @PostMapping("/{id}/leave")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void leave(@AuthenticationPrincipal UserDetails principal, @PathVariable("id") String ref) {
        conversationService.leave(principal.getUsername(), conversationRefs.idOf(ref));
    }

    /**
     * Counter payload for the inbox badge.
     */
    public record UnreadCountDto(long count) {
    }
}
