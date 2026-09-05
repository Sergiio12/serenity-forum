package com.serenity.forum.user;

import com.serenity.forum.common.PageResponse;
import jakarta.validation.Valid;

import java.util.List;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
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

    public MembersController(UserService userService) {
        this.userService = userService;
    }

    /**
     * Lists the member directory sorted by activity.
     */
    @GetMapping
    public PageResponse<MemberCardDto> members(@RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size, @RequestParam(required = false) String sort) {
        return userService.listMembers(page, size, sort);
    }

    /**
     * Lists the members seen recently, for the "members online" widget.
     */
    @GetMapping("/online")
    public List<MemberCardDto> online() {
        return userService.listOnline();
    }

    /**
     * Returns the public profile of a member.
     */
    @GetMapping("/{username}")
    public MemberProfileDto profile(@PathVariable String username) {
        return userService.getProfile(username);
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
}
