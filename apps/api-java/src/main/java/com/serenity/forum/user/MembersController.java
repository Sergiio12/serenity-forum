package com.serenity.forum.user;

import com.serenity.forum.audit.AuditActors;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.ignore.IgnoreService;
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

    private final UserService userService;
    private final FollowService followService;
    private final SettingsService settingsService;
    private final IgnoreService ignoreService;
    private final BirthdayService birthdays;

    public MembersController(UserService userService, FollowService followService, SettingsService settingsService,
            IgnoreService ignoreService, BirthdayService birthdays) {
        this.userService = userService;
        this.followService = followService;
        this.settingsService = settingsService;
        this.ignoreService = ignoreService;
        this.birthdays = birthdays;
    }

    /**
     * Lists the member directory sorted by activity, optionally narrowed to
     * usernames containing {@code q}.
     */
    @GetMapping
    public PageResponse<MemberCardDto> members(@RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size, @RequestParam(required = false) String sort,
            @RequestParam(required = false) String q) {
        return userService.listMembers(page, size, sort, q);
    }

    /**
     * Lists the members seen recently, for the "members online" widget.
     */
    @GetMapping("/online")
    public List<MemberCardDto> online() {
        return userService.listOnline();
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
        boolean birthdayToday = birthdays.isBirthday(profile.birthDate());
        return profile.withViewerContext(ignoring, birthdayToday);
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

    /**
     * Lists the followers of a member.
     */
    @GetMapping("/{username}/followers")
    public List<MemberCardDto> followers(@PathVariable String username) {
        return followService.followers(username);
    }

    /**
     * Lists the members this member follows.
     */
    @GetMapping("/{username}/following")
    public List<MemberCardDto> following(@PathVariable String username) {
        return followService.following(username);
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
