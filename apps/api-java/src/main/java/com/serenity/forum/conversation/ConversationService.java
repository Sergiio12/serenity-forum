package com.serenity.forum.conversation;

import com.serenity.forum.common.Pagination;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.ignore.UserIgnoreRepository;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.common.WriteAccess;
import com.serenity.forum.moderation.IsolationService;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.Notice;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.MemberCardDto;
import com.serenity.forum.user.UserService;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Private conversations between members: inbox, reading, replying, marking as
 * read and leaving. Only participants can access a conversation and staff
 * moderation still applies to who can write (silenced members cannot).
 */
@Service
public class ConversationService {

    private static final int EXCERPT_LENGTH = 90;
    private static final int MAX_MESSAGES_SHOWN = 200;

    private final ConversationRepository conversationRepository;
    private final ConversationParticipantRepository participantRepository;
    private final ConversationMessageRepository messageRepository;
    private final UserService userService;
    private final NotificationService notificationService;
    private final IsolationService isolationService;
    private final com.serenity.forum.user.SettingsService settingsService;
    private final UserIgnoreRepository ignores;

    @SuppressWarnings("checkstyle:ParameterNumber")
    public ConversationService(ConversationRepository conversationRepository,
            ConversationParticipantRepository participantRepository, ConversationMessageRepository messageRepository,
            UserService userService, NotificationService notificationService,
            IsolationService isolationService, com.serenity.forum.user.SettingsService settingsService,
            UserIgnoreRepository ignores) {
        this.ignores = ignores;
        this.conversationRepository = conversationRepository;
        this.participantRepository = participantRepository;
        this.messageRepository = messageRepository;
        this.userService = userService;
        this.notificationService = notificationService;
        this.isolationService = isolationService;
        this.settingsService = settingsService;
    }

    /**
     * Lists the inbox of a member, newest activity first.
     */
    @Transactional(readOnly = true)
    public PageResponse<ConversationSummaryDto> list(String viewerUsername, int page, int size) {
        ForumUser viewer = userService.requireUser(viewerUsername);
        Page<ConversationParticipant> rows = participantRepository
                .findActiveInbox(viewer.getId(), Pagination.limited(page, size));
        List<ConversationSummaryDto> items = toSummaries(viewer, rows.getContent());
        return new PageResponse<>(items, rows.getNumber(), rows.getSize(),
                rows.getTotalElements(), rows.getTotalPages());
    }

    /**
     * Counts the unread messages of a member across all their conversations.
     */
    @Transactional(readOnly = true)
    public long unreadCount(String viewerUsername) {
        ForumUser viewer = userService.requireUser(viewerUsername);
        return messageRepository.countUnreadForUser(viewer.getId(), Instant.EPOCH);
    }

    /**
     * Starts a conversation with the given recipients and posts the opening message.
     */
    @Transactional
    public ConversationDetailDto create(String viewerUsername, CreateConversationRequest request) {
        ForumUser viewer = userService.requireUser(viewerUsername);
        WriteAccess.requireWritable(viewer);
        List<ForumUser> recipients = resolveRecipients(viewer, request.recipients());
        for (ForumUser recipient : recipients) {
            if (isolationService.blocks(viewer, recipient)) {
                throw new ForbiddenException("Estás aislado: no puedes escribir a {0}.", recipient.getUsername());
            }
            if (!settingsService.acceptsDirectMessages(recipient, viewer)) {
                throw new ForbiddenException("{0} no acepta conversaciones privadas.", recipient.getUsername());
            }
        }

        Instant now = Instant.now();
        Conversation conversation = new Conversation(request.title().trim(), viewer, now);
        conversationRepository.save(conversation);
        participantRepository.save(new ConversationParticipant(conversation, viewer, now));
        for (ForumUser recipient : recipients) {
            participantRepository.save(new ConversationParticipant(conversation, recipient, now));
        }
        ConversationMessage opening = saveMessage(conversation, viewer, request.message().trim());
        for (ForumUser recipient : recipients) {
            notificationService.notify(recipient, viewer, NotificationType.MESSAGE, conversation.getId(),
                    conversation.getTitle(), Notice.of("{0} te ha escrito: {1}", viewer.getUsername(),
                            excerpt(request.message().trim())));
        }
        return toDetail(conversation, List.of(opening), 1);
    }

    /**
     * Loads a conversation with its message history. Only participants may
     * read it. A history longer than the window shows its newest messages —
     * the ones the reader came for — and reports the full size.
     */
    @Transactional(readOnly = true)
    public ConversationDetailDto detail(String viewerUsername, long conversationId) {
        ConversationParticipant participant = requireMembership(viewerUsername, conversationId);
        Conversation conversation = conversationRepository.findById(conversationId)
                .orElseThrow(() -> new NotFoundException("Conversación", conversationId));
        // Somebody who left keeps what they had read, not what the others said afterwards (S-93).
        Instant until = participant.getLeftAt();
        Pageable window = PageRequest.of(0, MAX_MESSAGES_SHOWN);
        List<ConversationMessage> newestFirst = until == null
                ? messageRepository.findWindowNewestFirst(conversationId, window)
                : messageRepository.findWindowNewestFirstUntil(conversationId, until, window);
        List<ConversationMessage> messages = new ArrayList<>(newestFirst);
        Collections.reverse(messages);
        long total;
        if (messages.size() < MAX_MESSAGES_SHOWN) {
            total = messages.size();
        } else {
            total = until == null ? messageRepository.countByConversationId(conversationId)
                    : messageRepository.countByConversationIdAndCreatedAtLessThanEqual(conversationId, until);
        }
        return toDetail(conversation, messages, total);
    }

    /**
     * Pages backwards through a conversation without offset pagination: the
     * oldest message already on screen is the exclusive cursor. A member who
     * left can only page through the same frozen history as {@link #detail}.
     */
    @Transactional(readOnly = true)
    public ConversationHistoryDto olderMessages(String viewerUsername, long conversationId, long before, int size) {
        ConversationParticipant participant = requireMembership(viewerUsername, conversationId);
        if (before <= 0) {
            throw new BadRequestException("El identificador del mensaje debe ser positivo.");
        }
        int limit = Pagination.pageSize(size);
        // One bounded extra row tells the client whether another page exists.
        Pageable window = PageRequest.of(0, limit + 1);
        Instant until = participant.getLeftAt();
        List<ConversationMessage> newestFirst = until == null
                ? messageRepository.findOlder(conversationId, before, window)
                : messageRepository.findOlderUntil(conversationId, before, until, window);
        boolean hasMore = newestFirst.size() > limit;
        List<ConversationMessage> messages = new ArrayList<>(
                newestFirst.subList(0, Math.min(limit, newestFirst.size())));
        Collections.reverse(messages);
        Set<ForumUser> authors = new LinkedHashSet<>();
        messages.forEach(message -> authors.add(message.getAuthor()));
        Map<Long, MemberCardDto> cards = userService.toCards(authors);
        return new ConversationHistoryDto(renderMessages(messages, cards), hasMore);
    }

    /**
     * Adds a reply from an active participant and notifies the other recipients.
     */
    @Transactional
    public ConversationMessageDto reply(String viewerUsername, long conversationId,
            ConversationMessageRequest request) {
        ForumUser viewer = userService.requireUser(viewerUsername);
        WriteAccess.requireWritable(viewer);
        ConversationParticipant participant = requireMembership(viewerUsername, conversationId);
        if (participant.getLeftAt() != null) {
            throw new ForbiddenException("Has abandonado esta conversación; no puedes volver a escribir en ella.");
        }
        requireStillWelcome(viewer, conversationId);
        ConversationMessage message = saveMessage(participant.getConversation(), viewer, request.body().trim());
        notifyOtherParticipants(participant.getConversation(), viewer, message);
        return toMessageDto(message);
    }

    /**
     * Marks a conversation as read up to the current moment.
     */
    @Transactional
    public void markRead(String viewerUsername, long conversationId) {
        ConversationParticipant participant = requireMembership(viewerUsername, conversationId);
        participant.setLastReadAt(Instant.now());
        participantRepository.save(participant);
    }

    /**
     * Leaves a conversation: the member stops receiving messages but keeps the history.
     */
    @Transactional
    public void leave(String viewerUsername, long conversationId) {
        ConversationParticipant participant = requireMembership(viewerUsername, conversationId);
        participant.leave(Instant.now());
        participantRepository.save(participant);
    }

    /**
     * An existing conversation is no shortcut around being ignored or around
     * an isolation (S-94): when any other participant still in it ignores the
     * author, or the team isolated the author from them, the reply is refused
     * with the one generic sentence.
     */
    private void requireStillWelcome(ForumUser author, long conversationId) {
        for (ConversationParticipant other : participantRepository
                .findByConversationIdAndLeftAtIsNullOrderByJoinedAtAscIdAsc(conversationId)) {
            ForumUser otherUser = other.getUser();
            Long otherId = otherUser.getId();
            if (otherId.equals(author.getId())) {
                continue;
            }
            if (ignores.existsByIgnorerIdAndIgnoredId(otherId, author.getId())
                    || isolationService.blocks(author, otherUser)) {
                throw new ForbiddenException(
                        "No puedes escribir en esta conversación: alguna de las personas no acepta tus mensajes.");
            }
        }
    }

    private ConversationParticipant requireMembership(String viewerUsername, long conversationId) {
        ForumUser viewer = userService.requireUser(viewerUsername);
        return participantRepository.findByConversationIdAndUserId(conversationId, viewer.getId())
                .orElseThrow(() -> new NotFoundException("Conversación", conversationId));
    }

    private List<ForumUser> resolveRecipients(ForumUser viewer, List<String> recipients) {
        LinkedHashSet<String> unique = new LinkedHashSet<>();
        for (String recipient : recipients) {
            String trimmed = recipient.trim();
            if (trimmed.equalsIgnoreCase(viewer.getUsername())) {
                throw new BadRequestException("No puedes iniciar una conversación contigo mismo.");
            }
            if (!unique.add(trimmed.toLowerCase(Locale.ROOT))) {
                throw new BadRequestException("Hay destinatarios repetidos en la conversación.");
            }
        }
        List<ForumUser> users = new ArrayList<>();
        for (String recipient : recipients) {
            users.add(userService.requireUser(recipient.trim()));
        }
        return users;
    }

    private ConversationMessage saveMessage(Conversation conversation, ForumUser author, String body) {
        Instant now = Instant.now();
        ConversationMessage message = new ConversationMessage(conversation, author, body, now);
        ConversationMessage saved = messageRepository.save(message);
        conversation.touch(now);
        conversationRepository.save(conversation);
        return saved;
    }

    private void notifyOtherParticipants(Conversation conversation, ForumUser author, ConversationMessage message) {
        for (ConversationParticipant participant : participantRepository
                .findByConversationIdAndLeftAtIsNullOrderByJoinedAtAscIdAsc(conversation.getId())) {
            notificationService.notify(participant.getUser(), author, NotificationType.MESSAGE, conversation.getId(),
                    conversation.getTitle(), Notice.of("{0} te ha escrito: {1}", author.getUsername(),
                            excerpt(message.getBody())));
        }
    }

    /**
     * The summaries of one inbox page from a fixed number of reads: the
     * recipients of every conversation, the newest message of each, the
     * unread counts and the member cards, each once for the whole page.
     */
    private List<ConversationSummaryDto> toSummaries(ForumUser viewer, List<ConversationParticipant> memberships) {
        if (memberships.isEmpty()) {
            return List.of();
        }
        List<Long> ids = memberships.stream().map(m -> m.getConversation().getId()).toList();
        Map<Long, List<ConversationParticipant>> recipients = participantRepository.findActiveByConversationIdIn(ids)
                .stream().collect(Collectors.groupingBy(p -> p.getConversation().getId(), LinkedHashMap::new,
                        Collectors.toList()));
        Map<Long, ConversationMessage> latest = new HashMap<>();
        for (ConversationMessage message : messageRepository.findLatestByConversationIdIn(ids)) {
            latest.put(message.getConversation().getId(), message);
        }
        Map<Long, Long> unread = new HashMap<>();
        for (Object[] row : messageRepository.countUnreadByConversation(viewer.getId(), ids, Instant.EPOCH)) {
            unread.put((Long) row[0], (Long) row[1]);
        }
        Set<ForumUser> members = new LinkedHashSet<>();
        for (ConversationParticipant membership : memberships) {
            members.add(membership.getConversation().getCreator());
            recipients.getOrDefault(membership.getConversation().getId(), List.of())
                    .forEach(p -> members.add(p.getUser()));
        }
        Map<Long, MemberCardDto> cards = userService.toCards(members);
        List<ConversationSummaryDto> summaries = new ArrayList<>(memberships.size());
        for (ConversationParticipant membership : memberships) {
            Conversation conversation = membership.getConversation();
            ConversationMessage last = latest.get(conversation.getId());
            ConversationSummaryDto.LastMessageDto preview = last == null
                    ? null
                    : new ConversationSummaryDto.LastMessageDto(last.getAuthor().getUsername(),
                            excerpt(last.getBody()), last.getCreatedAt());
            List<MemberCardDto> recipientCards = recipients.getOrDefault(conversation.getId(), List.of()).stream()
                    .map(p -> cards.get(p.getUser().getId())).toList();
            summaries.add(new ConversationSummaryDto(conversation.getId(), conversation.getPublicKey(),
                    conversation.getTitle(), cards.get(conversation.getCreator().getId()), recipientCards, preview,
                    unread.getOrDefault(conversation.getId(), 0L), conversation.getCreatedAt()));
        }
        return summaries;
    }

    private ConversationDetailDto toDetail(Conversation conversation, List<ConversationMessage> messages,
            long messageCount) {
        List<ConversationParticipant> recipients = participantRepository
                .findByConversationIdAndLeftAtIsNullOrderByJoinedAtAscIdAsc(conversation.getId());
        Set<ForumUser> members = new LinkedHashSet<>();
        members.add(conversation.getCreator());
        recipients.forEach(p -> members.add(p.getUser()));
        messages.forEach(m -> members.add(m.getAuthor()));
        Map<Long, MemberCardDto> cards = userService.toCards(members);
        return new ConversationDetailDto(conversation.getId(), conversation.getPublicKey(), conversation.getTitle(),
                cards.get(conversation.getCreator().getId()),
                recipients.stream().map(p -> cards.get(p.getUser().getId())).toList(), renderMessages(messages, cards),
                messageCount, conversation.getCreatedAt());
    }

    private List<ConversationMessageDto> renderMessages(List<ConversationMessage> messages,
            Map<Long, MemberCardDto> cards) {
        return messages.stream()
                .map(message -> new ConversationMessageDto(message.getId(), cards.get(message.getAuthor().getId()),
                        message.getBody(), message.getCreatedAt()))
                .toList();
    }

    private ConversationMessageDto toMessageDto(ConversationMessage message) {
        return new ConversationMessageDto(message.getId(), userService.toCard(message.getAuthor()),
                message.getBody(), message.getCreatedAt());
    }

    private String excerpt(String text) {
        String singleLine = text.replaceAll("\\s+", " ").trim();
        return singleLine.length() <= EXCERPT_LENGTH ? singleLine : singleLine.substring(0, EXCERPT_LENGTH) + "…";
    }
}
