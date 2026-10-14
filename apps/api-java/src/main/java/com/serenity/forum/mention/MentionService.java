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
        if (content == null || content.isBlank() || author == null) {
            return;
        }
        LinkedHashSet<String> usernames = new LinkedHashSet<>();
        Matcher matcher = MENTION_PATTERN.matcher(content);
        while (matcher.find()) {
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
            notificationService.notify(user, author, NotificationType.MENTION, threadId, postId, threadTitle,
                    threadTitle == null ? Notice.of("{0} te ha mencionado.", author.getUsername())
                            : Notice.of("{0} te ha mencionado en «{1}».", author.getUsername(), threadTitle));
        }
    }
}
