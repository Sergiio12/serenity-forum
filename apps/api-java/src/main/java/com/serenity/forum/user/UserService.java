package com.serenity.forum.user;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.common.Pagination;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.common.i18n.MessageKey;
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
    /** Discussions and messages listed under «actividad reciente» of a profile. */
    private static final int RECENT_ITEMS = 5;
    /** Longest username filter the directory bothers with (usernames are 20 characters at most). */
    private static final int MAX_QUERY_LENGTH = 40;
    /** The {@code rank} value that selects the team instead of a step of the ladder. */
    private static final String TEAM_RANK = "team";

    private final UserRepository userRepository;
    private final UserMapper userMapper;
    private final TrophyService trophyService;
    private final FollowService followService;
    private final SettingsService settingsService;
    private final UserViewStores stores;
    private final com.serenity.forum.moderation.UserWarningRepository warningRepository;
    private final com.serenity.forum.automod.WordFilterService wordFilters;

    @SuppressWarnings("checkstyle:ParameterNumber")
    public UserService(UserRepository userRepository, UserMapper userMapper, TrophyService trophyService,
            FollowService followService, SettingsService settingsService, UserViewStores stores,
            com.serenity.forum.moderation.UserWarningRepository warningRepository,
            com.serenity.forum.automod.WordFilterService wordFilters) {
        this.wordFilters = wordFilters;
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
     * <p>{@code rank} narrows it further to one rank: {@code team} for STAFF
     * and ADMIN accounts, or the slug of a step of the ladder
     * ({@link MemberTitle#getSlug()}) for the members whose points fall in
     * that step. A blank {@code rank} keeps the whole directory.
     *
     * @throws BadRequestException on a sort or a rank the directory does not
     *                             know, like the moderation log does with an
     *                             unknown action: a typo must not silently
     *                             become "by points" or "everyone"
     */
    @Transactional(readOnly = true)
    public PageResponse<MemberCardDto> listMembers(int page, int size, String sort, String query, String rank) {
        // Ties are broken by arrival (smaller id first), the same rule `rankOf`
        // uses, so the directory never disagrees with the announced position.
        Pageable pageable = Pagination.limited(page, size,
                Sort.by(Sort.Direction.DESC, sortProperty(sort)).and(Sort.by(Sort.Direction.ASC, "id")));
        String term = truncate(query == null ? "" : query.trim(), MAX_QUERY_LENGTH);
        Page<ForumUser> users = rankedMembers(term, rank == null ? "" : rank.trim(), pageable);
        Map<Long, MemberCardDto> cards = userMapper.toCards(users.getContent());
        return new PageResponse<>(users.map(user -> cards.get(user.getId())).getContent(), users.getNumber(),
                users.getSize(), users.getTotalElements(), users.getTotalPages());
    }

    private Page<ForumUser> rankedMembers(String term, String rank, Pageable pageable) {
        if (rank.isEmpty()) {
            return term.isEmpty()
                    ? userRepository.findAllActive(pageable)
                    : userRepository.findByUsernameContainingIgnoreCase(term, pageable);
        }
        if (TEAM_RANK.equals(rank)) {
            return userRepository.findActiveWithRoleIn(term, List.of(Role.STAFF, Role.ADMIN), pageable);
        }
        MemberTitle step = MemberTitle.fromSlug(rank).orElseThrow(() -> new BadRequestException(
                "Rango desconocido: {0}. Usa team o el nombre de un peldaño de la escalera.",
                truncate(rank, MAX_QUERY_LENGTH)));
        return userRepository.findActiveWithPointsBetween(term, step.getRequiredPoints(),
                step.getPointsOfNextStep(), pageable);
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
     * Loads a member with its row locked for the rest of the transaction: for
     * the writes that move one of its counters (S-71). Call it before anything
     * else loads the member in the same transaction.
     */
    @Transactional
    public ForumUser requireUserForUpdate(String username) {
        return userRepository.findByUsernameForUpdate(username)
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
     * Builds the full public profile of a member: stats, trophies and recent activity.
     */
    @Transactional(readOnly = true)
    public MemberProfileDto getProfile(String username, String viewerUsername) {
        // A sign-up that has not opened its link is not a member yet (ADR 0035):
        // findByUsername already hides it, here and in every other lookup.
        ForumUser user = requireUser(username);
        List<UserTrophyDto> trophies = trophyService.listEarnedByUser(user);
        boolean ownProfile = viewerUsername != null && viewerUsername.equals(username);
        boolean selfView = viewerUsername == null || ownProfile;
        ForumUser viewer = selfView ? null : userRepository.findByUsername(viewerUsername).orElse(null);
        // The viewer's row is read once; every social check below reuses it
        // instead of looking both usernames up again per question.
        boolean viewerFollows = viewer != null && followService.isFollowing(viewer, user);
        boolean followsYou = viewer != null && followService.isFollowing(user, viewer);
        // Authority rules of the community: the team can neither be ignored
        // nor reported, and the staff ignores nobody.
        boolean viewerCanIgnore = viewer != null && !viewer.isStaff() && !user.isStaff();
        boolean viewerCanReport = viewer != null && !user.isStaff();
        // Warnings are moderation data, like the sanctions of the card: the
        // member reads their own tally, the staff reads everybody's, and the
        // rest of the forum —anonymous readers included— reads nothing.
        boolean dossierVisible = ownProfile || (viewer != null && viewer.isStaff());
        Long warningPoints = dossierVisible ? warningRepository.sumPointsByUsername(username) : null;
        // The member's settings answer three questions of this page (presence,
        // card, cover): one read, shared by the three.
        UserSettings settings = settingsService.read(user);
        // "Viewing …" is presence: whoever browses privately hides it with the rest.
        String lastSection = SettingsService.isOnlineVisible(settings) ? user.getLastSection() : null;
        // Birth data, minimised (S-06): the full date only to its owner; day,
        // month, age and "today" to the rest, and only while kept visible.
        boolean birthdayVisible = ownProfile || SettingsService.isBirthdayVisible(settings);
        LocalDate birth = birthdayVisible ? user.getBirthDate() : null;
        MemberProfileDto.StatusDto status = latestStatus(user);
        return new MemberProfileDto(userMapper.toCard(user, settings), user.getBio(), user.getLocation(),
                ownProfile ? user.getBirthDate() : null, BirthdayService.monthDayOf(birth), user.getGender(),
                ageOf(birth), status, trophies, recentThreads(user),
                recentPosts(user), followService.followerCount(user), followService.followingCount(user),
                viewerFollows, followsYou, false, BirthdayService.isBirthday(birth), lastSection,
                SettingsService.coverStyleOf(settings), viewerCanIgnore, viewerCanReport, warningPoints,
                SettingsService.signatureOf(user, settings),
                stores.threads().countByAuthorIdAndDeletedFalseAndAwaitingReviewFalse(user.getId()));
    }

    /** Age in whole years from a birth date, or null when undisclosed. */
    private static Integer ageOf(LocalDate birth) {
        return birth == null ? null : Period.between(birth, LocalDate.now()).getYears();
    }

    /** The latest post the member wrote on their own wall, shown as their status. */
    private MemberProfileDto.StatusDto latestStatus(ForumUser user) {
        // A List, not a Page: the page would add a count of the whole wall
        // that nothing on the profile shows.
        return stores.wall().findLatestOwnStatus(user.getId(), PageRequest.of(0, 1)).stream()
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
        long position = userRepository.countRankedAbove(user.getTrophyPoints(), user.getId()) + 1;
        MemberTitle current = MemberTitle.resolve(user.getTrophyPoints());
        MemberTitle next = nextTitle(current);
        int pointsToNext = next == null ? 0 : next.getRequiredPoints() - user.getTrophyPoints();
        return new RankDto(position, userRepository.countMembers(), user.getTrophyPoints(),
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
     * Updates the biography and location of the logged-in member. The texts
     * go through the same word filter as a message (S-83): a signature is
     * printed under every post and a biography on a public page, so a word
     * the board refuses in a reply cannot come in through the profile.
     */
    @Transactional
    public SelfDto updateProfile(String username, UpdateProfileRequest request) {
        ForumUser user = userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        wordFilters.refuseIfMatched(String.join("\n", java.util.stream.Stream.of(request.bio(), request.location(),
                request.signature()).filter(java.util.Objects::nonNull).toList()), user,
                MessageKey.of("la biografía, la ubicación o la firma"));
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
        return stores.threads().findRecentByAuthorWithCategory(user.getId(), PageRequest.of(0, RECENT_ITEMS)).stream()
                .map(this::toRecentThread)
                .toList();
    }

    /** Every thread the member opened, newest first; same visibility rules as the profile summary. */
    @Transactional(readOnly = true)
    public PageResponse<MemberProfileDto.RecentThreadDto> threadsOf(String username, int page, int size) {
        ForumUser user = requireUser(username);
        return PageResponse.from(stores.threads()
                .pageByAuthorWithCategory(user.getId(), Pagination.limited(page, size))
                .map(this::toRecentThread));
    }

    /** Every message the member wrote in a living thread, newest first. */
    @Transactional(readOnly = true)
    public PageResponse<MemberProfileDto.RecentPostDto> postsOf(String username, int page, int size) {
        ForumUser user = requireUser(username);
        return PageResponse.from(stores.posts()
                .pageByAuthorWithThread(user.getId(), Pagination.limited(page, size))
                .map(this::toRecentPost));
    }

    private MemberProfileDto.RecentThreadDto toRecentThread(ForumThread thread) {
        return new MemberProfileDto.RecentThreadDto(thread.getId(), thread.getPublicKey(), thread.getTitle(),
                thread.getCategory().getSlug(), thread.getCategory().getName(), thread.getReplyCount(),
                thread.getCreatedAt());
    }

    private List<MemberProfileDto.RecentPostDto> recentPosts(ForumUser user) {
        return stores.posts().findRecentByAuthorWithThread(user.getId(), PageRequest.of(0, RECENT_ITEMS)).stream()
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
                    "Orden desconocido: {0}. Usa points, posts, likes o newest.", truncate(sort, MAX_QUERY_LENGTH));
        };
    }
}
