package com.serenity.forum.user;

import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.post.Post;
import com.serenity.forum.post.PostRepository;
import com.serenity.forum.thread.ForumThread;
import com.serenity.forum.thread.ForumThreadRepository;
import com.serenity.forum.trophy.MemberTitle;
import com.serenity.forum.trophy.TrophyService;
import com.serenity.forum.trophy.UserTrophyDto;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.List;

/**
 * Member directory: listings, public profiles and profile edition.
 */
@Service
public class UserService {

    private static final int RECENT_ACTIVITY_SIZE = 5;
    private static final int EXCERPT_LENGTH = 140;

    private final UserRepository userRepository;
    private final UserMapper userMapper;
    private final TrophyService trophyService;
    private final ForumThreadRepository threadRepository;
    private final PostRepository postRepository;
    private final FollowService followService;
    private final SettingsService settingsService;

    public UserService(UserRepository userRepository, UserMapper userMapper, TrophyService trophyService,
            ForumThreadRepository threadRepository, PostRepository postRepository, FollowService followService,
            SettingsService settingsService) {
        this.userRepository = userRepository;
        this.userMapper = userMapper;
        this.trophyService = trophyService;
        this.threadRepository = threadRepository;
        this.postRepository = postRepository;
        this.followService = followService;
        this.settingsService = settingsService;
    }

    /**
     * Lists members sorted by the given criterion: posts, likes, points or newest.
     */
    @Transactional(readOnly = true)
    public PageResponse<MemberCardDto> listMembers(int page, int size, String sort) {
        Pageable pageable = PageRequest.of(page, size, Sort.by(Sort.Direction.DESC, sortProperty(sort)));
        Page<MemberCardDto> cards = userRepository.findAllActive(pageable).map(userMapper::toCard);
        return new PageResponse<>(cards.getContent(), cards.getNumber(), cards.getSize(), cards.getTotalElements(),
                cards.getTotalPages());
    }

    /**
     * Loads a member entity by username or fails with a 404.
     */
    @Transactional(readOnly = true)
    public ForumUser requireUser(String username) {
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
    }

    /**
     * Builds the compact card of a member for listings and author chips.
     */
    public MemberCardDto toCard(ForumUser user) {
        return userMapper.toCard(user);
    }

    /**
     * Lists the members seen inside the online window, capped for the home widget.
     */
    @Transactional(readOnly = true)
    public List<MemberCardDto> listOnline() {
        Instant threshold = Instant.now().minus(Duration.ofMinutes(15));
        return userRepository.findByLastSeenAtAfterOrderByLastSeenAtDesc(threshold, PageRequest.of(0, 50))
                .stream()
                .filter(settingsService::isOnlineVisible)
                .map(userMapper::toCard)
                .toList();
    }

    /**
     * Builds the full public profile of a member: stats, trophies and recent activity.
     */
    @Transactional(readOnly = true)
    public MemberProfileDto getProfile(String username, String viewerUsername) {
        ForumUser user = userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        List<UserTrophyDto> trophies = trophyService.listEarnedByUser(user);
        boolean selfView = viewerUsername == null || viewerUsername.equals(username);
        ForumUser viewer = selfView ? null : userRepository.findByUsername(viewerUsername).orElse(null);
        boolean viewerFollows = !selfView && followService.isFollowing(viewerUsername, username);
        // Authority rules of the community: the team can neither be ignored
        // nor reported, and the staff ignores nobody.
        boolean viewerCanIgnore = viewer != null && !viewer.isStaff() && !user.isStaff();
        boolean viewerCanReport = viewer != null && !user.isStaff();
        return new MemberProfileDto(userMapper.toCard(user), user.getBio(), user.getLocation(),
                user.getBirthDate(), trophies, recentThreads(user), recentPosts(user),
                followService.followerCount(username), followService.followingCount(username), viewerFollows,
                false, false, settingsService.coverStyleOf(user), viewerCanIgnore, viewerCanReport);
    }

    /**
     * Builds the ranking snapshot of a member: position by trophy points and
     * the distance to the next title of the ladder.
     */
    @Transactional(readOnly = true)
    public RankDto rankOf(String username) {
        ForumUser user = userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        long position = userRepository.countByTrophyPointsGreaterThan(user.getTrophyPoints()) + 1;
        MemberTitle current = MemberTitle.resolve(user.getTrophyPoints());
        MemberTitle next = nextTitle(current);
        int pointsToNext = next == null ? 0 : next.getRequiredPoints() - user.getTrophyPoints();
        return new RankDto(position, userRepository.countByDeletedAtIsNull(), user.getTrophyPoints(),
                current.getDisplayName(), next == null ? null : next.getDisplayName(), pointsToNext);
    }

    private MemberTitle nextTitle(MemberTitle current) {
        MemberTitle[] ladder = MemberTitle.values();
        for (MemberTitle title : ladder) {
            if (title.getRequiredPoints() > current.getRequiredPoints()) {
                return title;
            }
        }
        return null;
    }

    /**
     * Updates the biography and location of the logged-in member.
     */
    @Transactional
    public SelfDto updateProfile(String username, UpdateProfileRequest request) {
        ForumUser user = userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        user.setBio(request.bio());
        user.setLocation(request.location());
        user.setSignature(request.signature());
        user.setBirthDate(BirthdayService.parseBirthDate(request.birthDate()));
        return userMapper.toSelf(user);
    }

    private List<MemberProfileDto.RecentThreadDto> recentThreads(ForumUser user) {
        return threadRepository.findTop5ByAuthorIdAndDeletedFalseOrderByCreatedAtDesc(user.getId()).stream()
                .map(this::toRecentThread)
                .toList();
    }

    private MemberProfileDto.RecentThreadDto toRecentThread(ForumThread thread) {
        return new MemberProfileDto.RecentThreadDto(thread.getId(), thread.getTitle(),
                thread.getCategory().getSlug(), thread.getCategory().getName(), thread.getReplyCount(),
                thread.getCreatedAt());
    }

    private List<MemberProfileDto.RecentPostDto> recentPosts(ForumUser user) {
        return postRepository.findTop5ByAuthorIdAndThreadDeletedFalseOrderByCreatedAtDesc(user.getId()).stream()
                .map(this::toRecentPost)
                .toList();
    }

    private MemberProfileDto.RecentPostDto toRecentPost(Post post) {
        return new MemberProfileDto.RecentPostDto(post.getId(), post.getThread().getId(),
                post.getThread().getTitle(), excerpt(post.getContent()), post.getCreatedAt());
    }

    private String excerpt(String content) {
        int end = Math.min(content.length(), EXCERPT_LENGTH);
        String text = content.substring(0, end);
        return end < content.length() ? text + "..." : text;
    }

    private String sortProperty(String sort) {
        return switch (sort == null ? "points" : sort) {
            case "posts" -> "postCount";
            case "likes" -> "likesReceived";
            case "newest" -> "createdAt";
            default -> "trophyPoints";
        };
    }
}
