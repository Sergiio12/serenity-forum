package com.serenity.forum.notification;

import com.serenity.forum.common.Pagination;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.ignore.UserIgnoreRepository;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.common.i18n.I18nConfig;
import com.serenity.forum.common.i18n.ServerMessages;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import com.serenity.forum.user.UserSettings;
import com.serenity.forum.user.UserSettingsRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * In-app notification delivery: creation helpers for every trigger plus the
 * reading endpoints used by the header bell.
 */
@Service
public class NotificationService {

    private static final int MAX_MESSAGE_LENGTH = 300;
    private static final int MAX_ARGS_LENGTH = 600;

    private final NotificationRepository notificationRepository;
    private final UserRepository userRepository;
    private final UserSettingsRepository settingsRepository;
    private final UserIgnoreRepository ignores;

    private final NotificationStreamService stream;
    private final PushDeliveryService pushDelivery;
    private final com.serenity.forum.thread.ForumThreadRepository threads;
    private final com.serenity.forum.conversation.ConversationRepository conversations;
    private final com.serenity.forum.post.PostRepository posts;
    private final ServerMessages messages;
    private final ObjectMapper mapper;

    @SuppressWarnings("checkstyle:ParameterNumber")
    public NotificationService(NotificationRepository notificationRepository, UserRepository userRepository,
            UserSettingsRepository settingsRepository, NotificationStreamService stream,
            PushDeliveryService pushDelivery,
            com.serenity.forum.thread.ForumThreadRepository threads,
            com.serenity.forum.conversation.ConversationRepository conversations,
            com.serenity.forum.post.PostRepository posts, ServerMessages messages, ObjectMapper mapper,
            UserIgnoreRepository ignores) {
        this.notificationRepository = notificationRepository;
        this.ignores = ignores;
        this.userRepository = userRepository;
        this.settingsRepository = settingsRepository;
        this.stream = stream;
        this.pushDelivery = pushDelivery;
        this.threads = threads;
        this.conversations = conversations;
        this.posts = posts;
        this.messages = messages;
        this.mapper = mapper;
    }

    /**
     * Delivers a notification unless the recipient is the actor themselves.
     * The notice is stored as template plus arguments, so the bell, the live
     * stream and the push all say it in the reader's language.
     */
    @Transactional(propagation = Propagation.REQUIRED)
    public void notify(ForumUser recipient, ForumUser actor, NotificationType type, Long threadId,
            String threadTitle, Notice notice) {
        notify(recipient, actor, type, threadId, null, threadTitle, notice);
    }

    /**
     * Same, for an event that happened on one message of the thread: the bell
     * will open the thread on the page of that message.
     */
    @Transactional(propagation = Propagation.REQUIRED)
    public void notify(ForumUser recipient, ForumUser actor, NotificationType type, Long threadId, Long postId,
            String threadTitle, Notice notice) {
        notifyTarget(recipient, actor, type, threadId, postId, threadTitle, null, notice);
    }

    /** A social event on a wall records its owner instead of guessing from the actor. */
    @Transactional(propagation = Propagation.REQUIRED)
    public void notifyOnProfile(ForumUser recipient, ForumUser actor, NotificationType type,
            String targetProfileUsername, Notice notice) {
        notifyTarget(recipient, actor, type, null, null, null, targetProfileUsername, notice);
    }

    @java.lang.SuppressWarnings("checkstyle:ParameterNumber")
    private void notifyTarget(ForumUser recipient, ForumUser actor, NotificationType type, Long threadId, Long postId,
            String threadTitle, String targetProfileUsername, Notice notice) {
        if (recipient == null || actor == null || recipient.getId().equals(actor.getId())) {
            return;
        }
        // Ignored members do not ring the bell. A notice from the team is not
        // from a person and must not be swallowed by an ignore (S-36).
        if (!type.fromTheTeam() && ignores.existsByIgnorerIdAndIgnoredId(recipient.getId(), actor.getId())) {
            return;
        }
        deliver(recipient, actor, type, threadId, postId, threadTitle, targetProfileUsername, notice);
    }

    /**
     * Like {@link #notify}, but silent when the same actor already notified
     * this recipient about the same object: a reaction removed and put back,
     * a follow undone and redone, must not ring the bell (nor the phone)
     * again. The social budget caps the pace; this removes the repeat (S-78).
     */
    @Transactional(propagation = Propagation.REQUIRED)
    @java.lang.SuppressWarnings("checkstyle:ParameterNumber")
    public void notifyOnce(ForumUser recipient, ForumUser actor, NotificationType type, Long threadId, Long postId,
            String threadTitle, Notice notice) {
        if (recipient == null || actor == null) {
            return;
        }
        boolean already = postId == null
                ? notificationRepository.existsByRecipientIdAndActorIdAndTypeAndPostIdIsNull(
                        recipient.getId(), actor.getId(), type)
                : notificationRepository.existsByRecipientIdAndActorIdAndTypeAndPostId(
                        recipient.getId(), actor.getId(), type, postId);
        if (!already) {
            notify(recipient, actor, type, threadId, postId, threadTitle, notice);
        }
    }

    /**
     * {@link #notifyOnce} for events that carry no message id to tell them
     * apart (a like on a wall post or comment): one bell per actor, recipient
     * and type within {@code window}. Several likes on one profile the same
     * day read as one «le gusta tu publicación», which is what they are.
     */
    @Transactional(propagation = Propagation.REQUIRED)
    public void notifyOncePer(ForumUser recipient, ForumUser actor, NotificationType type, Duration window,
            Notice notice) {
        notifyOncePerOnProfile(recipient, actor, type, window, null, notice);
    }

    /** The same rate limit for a wall event, keeping its actual destination. */
    @Transactional(propagation = Propagation.REQUIRED)
    public void notifyOncePerOnProfile(ForumUser recipient, ForumUser actor, NotificationType type, Duration window,
            String targetProfileUsername, Notice notice) {
        if (recipient == null || actor == null) {
            return;
        }
        boolean already = notificationRepository.existsByRecipientIdAndActorIdAndTypeAndPostIdIsNullAndCreatedAtAfter(
                recipient.getId(), actor.getId(), type, Instant.now().minus(window));
        if (!already) {
            notifyTarget(recipient, actor, type, null, null, null, targetProfileUsername, notice);
        }
    }

    /**
     * A notice about the account itself with nobody behind it (a sign-in from
     * a new address, B-84): stored without actor, so the bell shows it as a
     * message from the forum, and never silenced by the social preferences.
     */
    @Transactional(propagation = Propagation.REQUIRED)
    public void notifyFromTheSystem(ForumUser recipient, NotificationType type, Notice notice) {
        if (recipient == null) {
            return;
        }
        deliver(recipient, null, type, null, null, null, null, notice);
    }

    @java.lang.SuppressWarnings("checkstyle:ParameterNumber")
    private void deliver(ForumUser recipient, ForumUser actor, NotificationType type, Long threadId, Long postId,
            String threadTitle, String targetProfileUsername, Notice notice) {
        // An erased account has no inbox any more: a reply to its old thread
        // or a message in an old conversation must not refill it (S-38).
        if (recipient.isDeleted()) {
            return;
        }
        UserSettings settings = settingsRepository.findByUserId(recipient.getId()).orElse(null);
        if (!wantsNotification(settings, type)) {
            return;
        }
        Notification notification = new Notification();
        notification.setRecipient(recipient);
        notification.setActor(actor);
        notification.setType(type);
        notification.setThreadId(threadId);
        notification.setPostId(postId);
        notification.setThreadTitle(truncate(threadTitle, 150));
        notification.setTargetProfileUsername(targetProfileUsername);
        notification.setMessage(truncate(notice.text(), MAX_MESSAGE_LENGTH));
        String args = notice.argsJson(mapper);
        if (notice.template().length() <= MAX_MESSAGE_LENGTH && args.length() <= MAX_ARGS_LENGTH) {
            notification.setTemplate(notice.template());
            notification.setArgs(args);
        }
        notificationRepository.save(notification);
        if (!deliversLive(settings, type)) {
            return;
        }
        // No request behind a live delivery: the account language decides.
        Locale locale = settings == null || settings.getLang() == null
                ? I18nConfig.DEFAULT_LOCALE : Locale.forLanguageTag(settings.getLang());
        String text = textOf(notification, locale);
        stream.push(recipient.getUsername(), "notification", java.util.Map.of(
                "type", type.name(),
                "message", text,
                "unread", unreadCount(recipient.getUsername())));
        String target = pushTarget(notification);
        pushDelivery.enqueue(recipient.getUsername(), new PushDeliveryService.Payload(
                "Serenity", pushTextOf(type, actor, text, locale), target, "notification-" + notification.getId()));
    }

    /** A device opens the same kind of screen as the in-app bell. */
    private String pushTarget(Notification notification) {
        NotificationType type = notification.getType();
        if (type == NotificationType.SAFETY_SIGNAL) {
            return "/moderacion?pestana=senales";
        }
        if (type == NotificationType.APPEAL_FILED) {
            return "/moderacion?pestana=apelaciones";
        }
        if (type == NotificationType.SECURITY) {
            return "/ajustes?tab=cuenta";
        }
        if (notification.getTargetProfileUsername() != null) {
            return "/miembros/" + notification.getTargetProfileUsername();
        }
        if (type == NotificationType.PROFILE_POST) {
            return "/miembros/" + notification.getRecipient().getUsername();
        }
        if (type == NotificationType.FOLLOW && notification.getActor() != null) {
            return "/miembros/" + notification.getActor().getUsername();
        }
        if (notification.getThreadId() != null) {
            if (type == NotificationType.MESSAGE) {
                return "/mensajes/" + notification.getThreadId();
            }
            return "/t/" + notification.getThreadId() + (notification.getPostId() == null
                    ? "" : "#post-" + notification.getPostId());
        }
        // Some team notices and old wall events have no recoverable content.
        return "/notificaciones/" + notification.getId();
    }

    /**
     * What the device shows outside the session (S-106). Social notices made
     * of usernames and public titles travel as they are; everything carrying
     * somebody else's words or a reason of the team is reduced to who and what
     * kind, and the member reads the rest once signed in.
     */
    private String pushTextOf(NotificationType type, ForumUser actor, String text, Locale locale) {
        if (!type.isDiscreetOnDevices()) {
            return text.isEmpty() ? messages.translate("Tienes una notificación nueva.", locale) : text;
        }
        if (actor != null && type == NotificationType.MESSAGE) {
            return messages.translate("{0} te ha enviado un mensaje privado.", locale, actor.getUsername());
        }
        if (actor != null && type == NotificationType.PROFILE_POST) {
            return messages.translate("{0} ha escrito en tu perfil.", locale, actor.getUsername());
        }
        if (actor != null && type == NotificationType.PROFILE_REPLY) {
            return messages.translate("{0} ha comentado tu publicación.", locale, actor.getUsername());
        }
        return messages.translate("Tienes una notificación nueva.", locale);
    }

    /**
     * The text of a notification in the given language: rendered from the
     * template when the row has one, the stored Spanish otherwise (rows from
     * before templates, or arguments that did not fit the column).
     */
    String textOf(Notification notification, Locale locale) {
        if (notification.getTemplate() != null) {
            Object[] args = Notice.parseArgs(mapper, notification.getArgs());
            if (args != null) {
                return truncate(messages.translate(notification.getTemplate(), locale, args), MAX_MESSAGE_LENGTH);
            }
        }
        return notification.getMessage() == null ? "" : notification.getMessage();
    }

    /**
     * Honors the notification preferences of the recipient. Safety notices
     * (sanctions, warnings, role changes, moderation) are always delivered.
     */
    private boolean wantsNotification(UserSettings settings, NotificationType type) {
        if (settings == null) {
            return true;
        }
        return switch (type) {
            case REPLY -> settings.isNotifyReplies();
            case MENTION -> settings.isNotifyMentions();
            case LIKE, THANK -> settings.isNotifyLikes();
            case MESSAGE -> settings.isNotifyMessages();
            case FOLLOW -> settings.isNotifyFollows();
            default -> true;
        };
    }

    /**
     * Whether the notification is pushed live (SSE and Web Push) besides being
     * stored. A member in a wellbeing pause keeps every social notification
     * for later but is not interrupted by it; safety and moderation notices
     * (sanctions, warnings, role changes, reports, appeals) always get through.
     */
    static boolean deliversLive(UserSettings settings, NotificationType type) {
        if (settings == null || !settings.isPaused(Instant.now())) {
            return true;
        }
        return !type.isSocial();
    }

    /**
     * Lists the notifications of a member, newest first; only the unread ones
     * when {@code unreadOnly} is set, so a busy inbox can be triaged.
     */
    @Transactional(readOnly = true)
    public PageResponse<NotificationDto> list(String username, int page, int size, boolean unreadOnly) {
        Pageable pageable = Pagination.limited(page, size);
        Page<Notification> notifications = unreadOnly
                ? notificationRepository.pageUnreadFor(username, pageable)
                : notificationRepository.pageFor(username, pageable);
        return new PageResponse<>(toDtos(notifications.getContent()), notifications.getNumber(),
                notifications.getSize(), notifications.getTotalElements(), notifications.getTotalPages());
    }

    /** The detail remains available when an old or deleted event has no other destination. */
    @Transactional(readOnly = true)
    public NotificationDto detail(long notificationId, String username) {
        Notification notification = notificationRepository.findById(notificationId)
                .orElseThrow(() -> new NotFoundException("Notificación", notificationId));
        if (!notification.getRecipient().getUsername().equals(username)) {
            // Do not reveal whether another member's notification exists.
            throw new NotFoundException("Notificación", notificationId);
        }
        return toDtos(List.of(notification)).get(0);
    }

    /**
     * Counts the unread notifications of a member.
     */
    @Transactional(readOnly = true)
    public long unreadCount(String username) {
        return notificationRepository.countByRecipientUsernameAndReadAtIsNull(username);
    }

    /**
     * Marks one notification as read. Only the recipient may do so.
     */
    @Transactional
    public void markRead(long notificationId, String username) {
        Notification notification = notificationRepository.findById(notificationId)
                .orElseThrow(() -> new NotFoundException("Notificación", notificationId));
        if (!notification.getRecipient().getUsername().equals(username)) {
            throw new ForbiddenException("Esa notificación no es tuya.");
        }
        notification.setReadAt(notification.getReadAt() == null ? java.time.Instant.now() : notification.getReadAt());
        notificationRepository.save(notification);
        stream.push(username, "refresh", java.util.Map.of("unread", unreadCount(username)));
    }

    /**
     * Marks every notification of a member as read.
     */
    @Transactional
    public void markAllRead(String username) {
        ForumUser user = userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        notificationRepository.markAllAsRead(user.getId(), java.time.Instant.now());
        stream.push(username, "refresh", java.util.Map.of("unread", 0L));
    }

    /**
     * Deletes one notification. Only the recipient may do so.
     */
    @Transactional
    public void delete(long notificationId, String username) {
        Notification notification = notificationRepository.findById(notificationId)
                .orElseThrow(() -> new NotFoundException("Notificación", notificationId));
        if (!notification.getRecipient().getUsername().equals(username)) {
            throw new ForbiddenException("Esa notificación no es tuya.");
        }
        // Discarding hides the notification for its recipient without destroying
        // it: the row keeps who dismissed it and when.
        notification.markDeleted(notification.getRecipient().getId());
        stream.push(username, "refresh", java.util.Map.of("unread", unreadCount(username)));
    }

    /**
     * Renders a page of stored notifications: the public keys of every thread, conversation and
     * message the notifications link to are resolved in one read each, instead
     * of one per row. A removed message hides itself through the entity's
     * soft-delete restriction, so its key comes back null and the client opens
     * the thread; same for a removed thread, which leaves the row without link.
     */
    public List<NotificationDto> toDtos(List<Notification> notifications) {
        Set<Long> threadIds = new HashSet<>();
        Set<Long> conversationIds = new HashSet<>();
        Set<Long> postIds = new HashSet<>();
        for (Notification notification : notifications) {
            if (notification.getThreadId() != null) {
                (notification.getType() == NotificationType.MESSAGE ? conversationIds : threadIds)
                        .add(notification.getThreadId());
            }
            if (notification.getPostId() != null) {
                postIds.add(notification.getPostId());
            }
        }
        Map<Long, String> threadKeys = new HashMap<>();
        if (!threadIds.isEmpty()) {
            threads.findAllById(threadIds).forEach(t -> threadKeys.put(t.getId(), t.getPublicKey()));
        }
        Map<Long, String> conversationKeys = new HashMap<>();
        if (!conversationIds.isEmpty()) {
            conversations.findAllById(conversationIds).forEach(c -> conversationKeys.put(c.getId(), c.getPublicKey()));
        }
        Map<Long, String> postKeys = new HashMap<>();
        if (!postIds.isEmpty()) {
            posts.findAllById(postIds).forEach(p -> postKeys.put(p.getId(), p.getPublicKey()));
        }
        Locale locale = LocaleContextHolder.getLocale();
        List<NotificationDto> rendered = new ArrayList<>(notifications.size());
        for (Notification notification : notifications) {
            Long linkId = notification.getThreadId();
            String threadKey = linkId == null ? null
                    : notification.getType() == NotificationType.MESSAGE ? conversationKeys.get(linkId)
                    : threadKeys.get(linkId);
            String postKey = notification.getPostId() == null ? null : postKeys.get(notification.getPostId());
            // The row keeps the actor for the audit; the member does not get
            // the name behind a team notice (S-36).
            boolean signed = notification.getActor() != null && !notification.getType().fromTheTeam();
            rendered.add(new NotificationDto(notification.getId(),
                    signed ? notification.getActor().getUsername() : null,
                    notification.getType().name(), linkId, threadKey,
                    notification.getPostId(), postKey,
                    notification.getThreadTitle(), textOf(notification, locale), notification.getReadAt() != null,
                    notification.getCreatedAt(), notification.getTargetProfileUsername()));
        }
        return rendered;
    }

    private String truncate(String text, int maxLength) {
        if (text == null) {
            return null;
        }
        return text.length() <= maxLength ? text : text.substring(0, maxLength);
    }
}
