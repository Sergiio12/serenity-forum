package com.serenity.forum.user;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.Pagination;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.post.Post;
import com.serenity.forum.thread.ForumThread;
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
import java.time.LocalDate;
import java.time.Period;
import java.util.Collection;
import java.util.List;
import java.util.Map;

/**
 * Member directory: listings, public profiles and profile edition.
 */
@Service
public class UserService {

    private static final int RECENT_ACTIVITY_SIZE = 5;
    private static final int EXCERPT_LENGTH = 140;
    /** Longest username filter the directory bothers with (usernames are 20 characters at most). */
    private static final int MAX_QUERY_LENGTH = 40;

    private final UserRepository userRepository;
    private final UserMapper userMapper;
    private final TrophyService trophyService;
    private final FollowService followService;
    private final SettingsService settingsService;
    private final UserViewStores stores;
    private final com.serenity.forum.moderation.UserWarningRepository warningRepository;

    public UserService(UserRepository userRepository, UserMapper userMapper, TrophyService trophyService,
            FollowService followService, SettingsService settingsService, UserViewStores stores,
            com.serenity.forum.moderation.UserWarningRepository warningRepository) {
        this.userRepository = userRepository;
        this.userMapper = userMapper;
        this.trophyService = trophyService;
        this.followService = followService;
        this.settingsService = settingsService;
        this.stores = stores;
        this.warningRepository = warningRepository;
    }

    /**
     * Lists members sorted by the given criterion: posts, likes, points or newest.
     * A non-blank {@code query} narrows the directory to usernames containing it
     * (case insensitive), keeping the sort; the search page and the admin
     * console used to go through the global search for this, which also ran
     * the thread and message queries and capped the members at ten.
     *
     * @throws BadRequestException on a sort the directory does not know, like
     *                             the moderation log does with an unknown
     *                             action: a typo must not silently become
     *                             "by points"
     */
    @Transactional(readOnly = true)
    public PageResponse<MemberCardDto> listMembers(int page, int size, String sort, String query) {
        Pageable pageable = Pagination.limited(page, size, Sort.by(Sort.Direction.DESC, sortProperty(sort)));
        String term = query == null ? "" : query.trim();
        Page<ForumUser> users = term.isEmpty()
                ? userRepository.findAllActive(pageable)
                : userRepository.findByUsernameContainingIgnoreCase(truncate(term, MAX_QUERY_LENGTH), pageable);
        Map<Long, MemberCardDto> cards = userMapper.toCards(users.getContent());
        return new PageResponse<>(users.map(user -> cards.get(user.getId())).getContent(), users.getNumber(),
                users.getSize(), users.getTotalElements(), users.getTotalPages());
    }

    private static String truncate(String value, int max) {
        return value.length() <= max ? value : value.substring(0, max);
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

    /** The cards of a listing, keyed by member id, with one settings query for all. */
    public Map<Long, MemberCardDto> toCards(Collection<ForumUser> users) {
        return userMapper.toCards(users);
    }

    /**
     * Lists the members seen inside the online window, capped for the home widget.
     */
    @Transactional(readOnly = true)
    public List<MemberCardDto> listOnline() {
        Instant threshold = Instant.now().minus(Duration.ofMinutes(15));
        List<ForumUser> seen = userRepository.findByLastSeenAtAfterOrderByLastSeenAtDesc(threshold,
                PageRequest.of(0, 50));
        Map<Long, UserSettings> settings = settingsService.readAll(seen);
        return seen.stream()
                .filter(user -> SettingsService.isOnlineVisible(settings.get(user.getId())))
                .map(user -> userMapper.toCard(user, settings.get(user.getId())))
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
        boolean ownProfile = viewerUsername != null && viewerUsername.equals(username);
        boolean selfView = viewerUsername == null || ownProfile;
        ForumUser viewer = selfView ? null : userRepository.findByUsername(viewerUsername).orElse(null);
        boolean viewerFollows = !selfView && followService.isFollowing(viewerUsername, username);
        boolean followsYou = !selfView && followService.isFollowing(username, viewerUsername);
        // Authority rules of the community: the team can neither be ignored
        // nor reported, and the staff ignores nobody.
        boolean viewerCanIgnore = viewer != null && !viewer.isStaff() && !user.isStaff();
        boolean viewerCanReport = viewer != null && !user.isStaff();
        // Warnings are moderation data, like the sanctions of the card: the
        // member reads their own tally, the staff reads everybody's, and the
        // rest of the forum —anonymous readers included— reads nothing.
        boolean dossierVisible = ownProfile || (viewer != null && viewer.isStaff());
        Long warningPoints = dossierVisible ? warningRepository.sumPointsByUsername(username) : null;
        // "Viewing …" is presence: whoever browses privately hides it with the rest.
        String lastSection = settingsService.isOnlineVisible(user) ? user.getLastSection() : null;
        Integer age = ageOf(user);
        MemberProfileDto.StatusDto status = latestStatus(user);
        return new MemberProfileDto(userMapper.toCard(user), user.getBio(), user.getLocation(),
                user.getBirthDate(), user.getGender(), age, status, trophies, recentThreads(user),
                recentPosts(user), followService.followerCount(username), followService.followingCount(username),
                viewerFollows, followsYou, false, false, lastSection,
                settingsService.coverStyleOf(user), viewerCanIgnore, viewerCanReport, warningPoints);
    }

    /** Age in whole years from the public birth date, or null when undisclosed. */
    private static Integer ageOf(ForumUser user) {
        LocalDate birth = user.getBirthDate();
        return birth == null ? null : Period.between(birth, LocalDate.now()).getYears();
    }

    /** The latest post on the member's own wall, shown as their status. */
    private MemberProfileDto.StatusDto latestStatus(ForumUser user) {
        return stores.wall().findByOwnerUsernameOrderByCreatedAtDescIdDesc(user.getUsername(),
                PageRequest.of(0, 1)).getContent().stream()
                .findFirst()
                .map(post -> new MemberProfileDto.StatusDto(post.getBody(), post.getCreatedAt()))
                .orElse(null);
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
        user.setGender(parseGender(request.gender()));
        return userMapper.toSelf(user);
    }

    /** Normalizes the gender choice; blank clears it. */
    private static String parseGender(String gender) {
        return gender == null || gender.isBlank() ? null : gender.trim();
    }

    private List<MemberProfileDto.RecentThreadDto> recentThreads(ForumUser user) {
        return stores.threads()
                .findTop5ByAuthorIdAndDeletedFalseAndAwaitingReviewFalseOrderByCreatedAtDesc(user.getId()).stream()
                .map(this::toRecentThread)
                .toList();
    }

    private MemberProfileDto.RecentThreadDto toRecentThread(ForumThread thread) {
        return new MemberProfileDto.RecentThreadDto(thread.getId(), thread.getPublicKey(), thread.getTitle(),
                thread.getCategory().getSlug(), thread.getCategory().getName(), thread.getReplyCount(),
                thread.getCreatedAt());
    }

    private List<MemberProfileDto.RecentPostDto> recentPosts(ForumUser user) {
        return stores.posts()
                .findTop5ByAuthorIdAndThreadDeletedFalseAndQuarantinedFalseOrderByCreatedAtDesc(user.getId()).stream()
                .map(this::toRecentPost)
                .toList();
    }

    private MemberProfileDto.RecentPostDto toRecentPost(Post post) {
        return new MemberProfileDto.RecentPostDto(post.getId(), post.getThread().getId(),
                post.getThread().getPublicKey(), post.getThread().getTitle(), excerpt(post.getContent()),
                post.getCreatedAt());
    }

    private String excerpt(String content) {
        int end = Math.min(content.length(), EXCERPT_LENGTH);
        String text = content.substring(0, end);
        return end < content.length() ? text + "..." : text;
    }

    private String sortProperty(String sort) {
        return switch (sort == null || sort.isBlank() ? "points" : sort) {
            case "points" -> "trophyPoints";
            case "posts" -> "postCount";
            case "likes" -> "likesReceived";
            case "newest" -> "createdAt";
            default -> throw new BadRequestException(
                    "Orden desconocido: " + truncate(sort, MAX_QUERY_LENGTH) + ". Usa points, posts, likes o newest.");
        };
    }
}
