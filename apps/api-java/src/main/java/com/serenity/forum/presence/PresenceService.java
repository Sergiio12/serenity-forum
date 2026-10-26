package com.serenity.forum.presence;

import com.serenity.forum.automod.WordFilterService;
import com.serenity.forum.common.Pagination;
import com.serenity.forum.common.i18n.MessageKey;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.MemberCardDto;
import com.serenity.forum.user.SettingsService;
import com.serenity.forum.user.UserMapper;
import com.serenity.forum.user.UserRepository;
import com.serenity.forum.user.UserSettings;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * Who-is-online use cases. A member counts as online when seen inside the
 * online window and their privacy settings allow it.
 */
@Service
public class PresenceService {

    /**
     * The window a member stays online after their last request.
     */
    static final Duration ONLINE_WINDOW = Duration.ofMinutes(15);

    private final UserRepository users;
    private final UserMapper userMapper;
    private final SettingsService settings;
    private final WordFilterService wordFilters;

    public PresenceService(UserRepository users, UserMapper userMapper, SettingsService settings,
            WordFilterService wordFilters) {
        this.users = users;
        this.userMapper = userMapper;
        this.settings = settings;
        this.wordFilters = wordFilters;
    }

    /**
     * The members seen recently, staff first and then by recency.
     */
    @Transactional(readOnly = true)
    public List<OnlineMemberDto> onlineMembers(int limit) {
        return summary(limit).members();
    }

    /**
     * The full summary for the who-is-online page and the home widget.
     */
    @Transactional(readOnly = true)
    public PresenceSummaryDto summary(int limit) {
        // A negative limit was an IllegalArgumentException out of the stream,
        // and so a 500 for `?limit=-1`; the shown rows are capped like a page.
        int rows = Pagination.pageSize(limit);
        List<ForumUser> visible = visibleOnlineUsers();
        List<ForumUser> shown = visible.stream().limit(rows).toList();
        Map<Long, MemberCardDto> cards = userMapper.toCards(shown);
        List<OnlineMemberDto> members = shown.stream()
                .map(user -> new OnlineMemberDto(cards.get(user.getId()), user.isStaff()))
                .toList();
        long staff = visible.stream().filter(ForumUser::isStaff).count();
        return new PresenceSummaryDto(members, visible.size(), staff);
    }

    /**
     * Marks the section the member is viewing right now ("viewing …") and
     * refreshes their presence timestamp.
     */
    @Transactional
    public void ping(String username, String section) {
        // The section is shown on the profile as «viendo …»: plain text by
        // validation, and the word filter applies as to any message (S-83).
        users.findByUsername(username).ifPresent(user -> wordFilters.refuseIfMatched(section, user,
                MessageKey.of("la sección")));
        // One update in place: a heartbeat is not an edit of the account, so
        // it must not stamp the trail nor open a revision (see the repository).
        users.recordSection(username, section.trim(), Instant.now());
    }

    private List<ForumUser> visibleOnlineUsers() {
        Instant threshold = Instant.now().minus(ONLINE_WINDOW);
        List<ForumUser> seen = users.findByLastSeenAtAfterOrderByLastSeenAtDesc(threshold, PageRequest.of(0, 300));
        Map<Long, UserSettings> visibility = settings.readAll(seen);
        return seen.stream()
                .filter(user -> SettingsService.isOnlineVisible(visibility.get(user.getId())))
                .sorted((left, right) -> {
                    if (left.isStaff() != right.isStaff()) {
                        return left.isStaff() ? -1 : 1;
                    }
                    return left.getUsername().compareToIgnoreCase(right.getUsername());
                })
                .toList();
    }
}
