package com.serenity.forum.user;

import com.serenity.forum.audit.AuditActors;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.ignore.IgnoreService;
import com.serenity.forum.presence.OnlineMemberDto;
import com.serenity.forum.presence.PresenceService;
import jakarta.validation.Valid;

import java.util.List;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Member directory endpoints: listings, profiles and profile edition.
 */
@RestController
@RequestMapping("/api/members")
public class MembersController {

    /** Cards served by the legacy online route, the same cap the widget asks the summary for. */
    private static final int ONLINE_CARDS = 60;

    private final UserService userService;
    private final FollowService followService;
    private final SettingsService settingsService;
    private final IgnoreService ignoreService;
    private final BirthdayService birthdays;
    private final PresenceService presence;
    private final MemberHighlightsService highlightService;

    public MembersController(UserService userService, FollowService followService, SettingsService settingsService,
            IgnoreService ignoreService, BirthdayService birthdays, PresenceService presence,
            MemberHighlightsService highlights) {
        this.userService = userService;
        this.followService = followService;
        this.settingsService = settingsService;
        this.ignoreService = ignoreService;
        this.birthdays = birthdays;
        this.presence = presence;
        this.highlightService = highlights;
    }

    /**
     * Lists the member directory sorted by activity, optionally narrowed to
     * usernames containing {@code q} and to one {@code rank} ({@code team} or
     * a step of the ladder: new, active, known, veteran, expert, legend).
     */
    @GetMapping
    public PageResponse<MemberCardDto> members(@RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size, @RequestParam(required = false) String sort,
            @RequestParam(required = false) String q, @RequestParam(required = false) String rank) {
        return userService.listMembers(page, size, sort, q, rank);
    }

    /**
     * Highlights the members whose visible contributions shaped the current
     * UTC month. The endpoint is public and returns an empty list for a quiet
     * new month rather than manufacturing a winner from lifetime counters.
     */
    @GetMapping("/highlights")
    public List<MonthlyHighlightDto> highlights(@RequestParam(defaultValue = "3") int limit,
            @RequestParam(required = false) String category) {
        return highlightService.current(limit, category);
    }

    /**
     * The members seen recently as plain cards, staff first. Same source as
     * {@code GET /api/presence/online}: this route kept its own copy of the
     * rule —fifty rows, by recency, no totals— and the home widget and the
     * «Conectados» page could disagree on who was online.
     */
    @GetMapping("/online")
    public List<MemberCardDto> online() {
        return presence.onlineMembers(ONLINE_CARDS).stream().map(OnlineMemberDto::card).toList();
    }

    /**
     * Returns the public profile of a member, enriched with the social graph
     * from the point of view of the caller.
     */
    @GetMapping("/{username}")
    public MemberProfileDto profile(@PathVariable String username,
            @AuthenticationPrincipal UserDetails viewer) {
        String viewerName = viewer == null ? null : viewer.getUsername();
        MemberProfileDto profile = userService.getProfile(username, viewerName);
        // The principal already carries the viewer's id (the authentication
        // filter rebuilt it from the row): no need to look the viewer up again.
        boolean ignoring = viewerName != null && !viewerName.equals(username)
                && ignoreService.isIgnoring(AuditActors.currentOrNull(), username);
        return profile.withViewerContext(ignoring);
    }

    /**
     * The members whose birthday is today or falls inside the coming days.
     */
    @GetMapping("/birthdays")
    public java.util.List<BirthdayDto> birthdays(
            @org.springframework.web.bind.annotation.RequestParam(defaultValue = "7") int windowDays) {
        return birthdays.upcoming(windowDays);
    }

    /**
     * Makes the logged-in member follow another member.
     */
    @PostMapping("/{username}/follow")
    public ResponseEntity<Void> follow(@PathVariable String username,
            @AuthenticationPrincipal UserDetails principal) {
        followService.follow(principal.getUsername(), username);
        return ResponseEntity.status(HttpStatus.CREATED).build();
    }

    /**
     * Undoes the follow of another member.
     */
    @DeleteMapping("/{username}/follow")
    public ResponseEntity<Void> unfollow(@PathVariable String username,
            @AuthenticationPrincipal UserDetails principal) {
        followService.unfollow(principal.getUsername(), username);
        return ResponseEntity.noContent().build();
    }

    /** The threads a member opened, paged (the profile shows five and walks the rest from here). */
    @GetMapping("/{username}/threads")
    public PageResponse<MemberProfileDto.RecentThreadDto> threads(@PathVariable String username,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return userService.threadsOf(username, page, size);
    }

    /** The messages a member wrote, paged. */
    @GetMapping("/{username}/posts")
    public PageResponse<MemberProfileDto.RecentPostDto> posts(@PathVariable String username,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return userService.postsOf(username, page, size);
    }

    /** The followers of a member, newest first, paged like every public list (S-104). */
    @GetMapping("/{username}/followers")
    public PageResponse<MemberCardDto> followers(@PathVariable String username,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return followService.followers(username, page, size);
    }

    /** The members this member follows, newest first, paged. */
    @GetMapping("/{username}/following")
    public PageResponse<MemberCardDto> following(@PathVariable String username,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "20") int size) {
        return followService.following(username, page, size);
    }

    /**
     * Returns the ranking position of a member and the distance to the next title.
     */
    @GetMapping("/{username}/rank")
    public RankDto rank(@PathVariable String username) {
        return userService.rankOf(username);
    }

    /**
     * Updates the logged-in member's own profile.
     */
    @PutMapping("/me")
    public SelfDto updateMe(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody UpdateProfileRequest request) {
        return userService.updateProfile(principal.getUsername(), request);
    }

    /**
     * Returns the settings of the logged-in member.
     */
    @GetMapping("/me/settings")
    public UserSettingsDto mySettings(@AuthenticationPrincipal UserDetails principal) {
        return settingsService.dtoOf(principal.getUsername());
    }

    /**
     * Updates the settings of the logged-in member.
     */
    @PutMapping("/me/settings")
    public UserSettingsDto updateMySettings(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody UpdateUserSettingsRequest request) {
        return settingsService.update(principal.getUsername(), request);
    }
}
