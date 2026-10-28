package com.serenity.forum.mention;

import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.Notice;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Parses {@code @username} mentions inside written content and delivers a
 * notification to every mentioned member, the way XenForo does. Mentions of
 * unknown usernames or of the author are ignored.
 */
@Service
public class MentionService {

    private static final Pattern MENTION_PATTERN = Pattern.compile("@([A-Za-z0-9_]{2,20})");

    /**
     * Members one message can call by name (S-114). A mention is a bell —and
     * a phone— for somebody who did not ask for it, and a 20,000-character
     * message holds room for hundreds; the first ten in order of appearance
     * are notified, the rest stay as plain text.
     */
    public static final int MAX_MENTIONS_PER_MESSAGE = 10;

    private final UserRepository userRepository;
    private final NotificationService notificationService;

    public MentionService(UserRepository userRepository, NotificationService notificationService) {
        this.userRepository = userRepository;
        this.notificationService = notificationService;
    }

    /**
     * Scans the content and notifies every valid mentioned member.
     */
    @Transactional
    public void notifyMentions(String content, ForumUser author, Long threadId, String threadTitle) {
        notifyMentions(content, author, threadId, null, threadTitle);
    }

    /**
     * Same, for a mention written in one message of a thread: the notification
     * points at that message.
     */
    @Transactional
    public void notifyMentions(String content, ForumUser author, Long threadId, Long postId, String threadTitle) {
        notifyMentionsAt(content, author, threadId, postId, threadTitle, null);
    }

    /** A mention on a wall keeps the owner, who may not be the author or recipient. */
    @Transactional
    public void notifyMentionsOnProfile(String content, ForumUser author, String ownerUsername) {
        notifyMentionsAt(content, author, null, null, null, ownerUsername);
    }

    @java.lang.SuppressWarnings("checkstyle:ParameterNumber")
    private void notifyMentionsAt(String content, ForumUser author, Long threadId, Long postId, String threadTitle,
            String ownerUsername) {
        if (content == null || content.isBlank() || author == null) {
            return;
        }
        LinkedHashSet<String> usernames = new LinkedHashSet<>();
        Matcher matcher = MENTION_PATTERN.matcher(content);
        while (matcher.find() && usernames.size() < MAX_MENTIONS_PER_MESSAGE) {
            usernames.add(matcher.group(1));
        }
        if (usernames.isEmpty()) {
            return;
        }
        List<ForumUser> mentioned = userRepository.findByUsernameIn(List.copyOf(usernames));
        for (ForumUser user : mentioned) {
            if (user.getId().equals(author.getId())) {
                continue;
            }
            Notice notice = threadTitle == null ? Notice.of("{0} te ha mencionado.", author.getUsername())
                    : Notice.of("{0} te ha mencionado en «{1}».", author.getUsername(), threadTitle);
            if (ownerUsername != null) {
                notificationService.notifyOnProfile(user, author, NotificationType.MENTION, ownerUsername, notice);
            } else {
                notificationService.notify(user, author, NotificationType.MENTION, threadId, postId,
                        threadTitle, notice);
            }
        }
    }
}
