package com.serenity.forum.user;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ConflictException;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.common.Pagination;
import com.serenity.forum.ignore.UserIgnoreRepository;
import com.serenity.forum.notification.NotificationService;
import com.serenity.forum.notification.Notice;
import com.serenity.forum.notification.NotificationType;
import com.serenity.forum.security.PostingRateGuard;
import org.springframework.data.domain.Page;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Map;
import java.util.function.Function;

/**
 * XenForo style follower graph: members follow each other to keep their
 * activity close, with public follower and following lists.
 */
@Service
public class FollowService {

    private final PostingRateGuard flood;
    private final UserFollowRepository followRepository;
    private final UserRepository userRepository;
    private final UserMapper userMapper;
    private final NotificationService notificationService;
    private final UserIgnoreRepository ignores;

    public FollowService(UserFollowRepository followRepository, UserRepository userRepository,
            UserMapper userMapper, NotificationService notificationService, PostingRateGuard flood,
            UserIgnoreRepository ignores) {
        this.flood = flood;
        this.ignores = ignores;
        this.followRepository = followRepository;
        this.userRepository = userRepository;
        this.userMapper = userMapper;
        this.notificationService = notificationService;
    }

    /**
     * Makes one member follow another and notifies the followed member.
     */
    @Transactional
    public void follow(String followerUsername, String targetUsername) {
        if (followerUsername.equals(targetUsername)) {
            throw new BadRequestException("No puedes seguirte a ti mismo.");
        }
        ForumUser follower = requireUser(followerUsername);
        ForumUser followed = requireUser(targetUsername);
        if (followRepository.existsByFollowerIdAndFollowedId(follower.getId(), followed.getId())) {
            throw new ConflictException("Ya sigues a {0}.", followed.getUsername());
        }
        // Ignoring closes every door (S-31, S-35, S-88): whoever a member turned
        // away does not get to stand in their follower list either. The bell
        // was already silent for them; the refusal is the generic one.
        if (ignores.existsByIgnorerIdAndIgnoredId(followed.getId(), follower.getId())) {
            throw new ForbiddenException("No puedes seguir a este miembro.");
        }
        flood.checkSocial(followerUsername);
        UserFollow follow = new UserFollow();
        follow.setFollower(follower);
        follow.setFollowed(followed);
        followRepository.save(follow);
        notificationService.notifyOnce(followed, follower, NotificationType.FOLLOW, null, null, null,
                Notice.of("{0} ahora te sigue.", follower.getUsername()));
    }

    /**
     * Undoes a follow.
     */
    @Transactional
    public void unfollow(String followerUsername, String targetUsername) {
        requireUser(followerUsername);
        requireUser(targetUsername);
        ForumUser follower = requireUser(followerUsername);
        ForumUser followed = requireUser(targetUsername);
        long removed = followRepository.deleteByFollowerIdAndFollowedId(follower.getId(), followed.getId());
        if (removed == 0) {
            throw NotFoundException.of("No sigues a {0}", targetUsername);
        }
    }

    /**
     * True when the viewer follows the target.
     */
    @Transactional(readOnly = true)
    public boolean isFollowing(String viewerUsername, String targetUsername) {
        ForumUser viewer = userRepository.findByUsername(viewerUsername).orElse(null);
        ForumUser target = userRepository.findByUsername(targetUsername).orElse(null);
        if (viewer == null || target == null) {
            return false;
        }
        return followRepository.existsByFollowerIdAndFollowedId(viewer.getId(), target.getId());
    }

    /**
     * Same check with both members already resolved: the profile reads it
     * twice (viewer → member and member → viewer) and had been looking both
     * rows up by username again for each direction.
     */
    @Transactional(readOnly = true)
    public boolean isFollowing(ForumUser viewer, ForumUser target) {
        return followRepository.existsByFollowerIdAndFollowedId(viewer.getId(), target.getId());
    }

    /**
     * Members that follow the given member, newest first, one page at a time:
     * the lists are public, so a popular member must not turn into a free
     * full-table read for whoever asks (S-104).
     */
    @Transactional(readOnly = true)
    public PageResponse<MemberCardDto> followers(String username, int page, int size) {
        ForumUser user = requireUser(username);
        Page<UserFollow> rows = followRepository.pageFollowers(user.getId(), Pagination.limited(page, size));
        return toCards(rows, UserFollow::getFollower);
    }

    /**
     * Members that the given member follows, newest first, one page at a time.
     */
    @Transactional(readOnly = true)
    public PageResponse<MemberCardDto> following(String username, int page, int size) {
        ForumUser user = requireUser(username);
        Page<UserFollow> rows = followRepository.pageFollowing(user.getId(), Pagination.limited(page, size));
        return toCards(rows, UserFollow::getFollowed);
    }

    /**
     * Number of followers of a member.
     */
    @Transactional(readOnly = true)
    public long followerCount(String username) {
        ForumUser user = requireUser(username);
        return followRepository.countByFollowedId(user.getId());
    }

    /** Number of followers of a member already resolved. */
    @Transactional(readOnly = true)
    public long followerCount(ForumUser user) {
        return followRepository.countByFollowedId(user.getId());
    }

    /**
     * Number of members the given member follows.
     */
    @Transactional(readOnly = true)
    public long followingCount(String username) {
        ForumUser user = requireUser(username);
        return followRepository.countByFollowerId(user.getId());
    }

    /** Number of members a member already resolved follows. */
    @Transactional(readOnly = true)
    public long followingCount(ForumUser user) {
        return followRepository.countByFollowerId(user.getId());
    }

    private ForumUser requireUser(String username) {
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
    }

    /** The cards of a page in order, their settings read once for all of them. */
    private PageResponse<MemberCardDto> toCards(Page<UserFollow> rows, Function<UserFollow, ForumUser> side) {
        List<ForumUser> members = rows.getContent().stream().map(side).toList();
        Map<Long, MemberCardDto> cards = userMapper.toCards(members);
        return new PageResponse<>(members.stream().map(member -> cards.get(member.getId())).toList(),
                rows.getNumber(), rows.getSize(), rows.getTotalElements(), rows.getTotalPages());
    }
}
