package com.serenity.forum.ignore;

import com.serenity.forum.user.MemberCardDto;
import com.serenity.forum.user.UserService;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Ignore endpoints: ignore, unignore and list the ignored members.
 */
@RestController
@RequestMapping("/api")
public class IgnoreController {

    private final IgnoreService ignoreService;
    private final UserService users;

    public IgnoreController(IgnoreService ignoreService, UserService users) {
        this.ignoreService = ignoreService;
        this.users = users;
    }

    /**
     * The members the signed-in viewer ignores.
     */
    @GetMapping("/members/me/ignored")
    public List<MemberCardDto> ignored(@AuthenticationPrincipal UserDetails principal) {
        return ignoreService.ignoredBy(users.requireUser(principal.getUsername()));
    }

    /**
     * Ignores a member.
     */
    @PutMapping("/members/{username}/ignore")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void ignore(@PathVariable String username, @AuthenticationPrincipal UserDetails principal) {
        ignoreService.ignore(users.requireUser(principal.getUsername()), username);
    }

    /**
     * Stops ignoring a member.
     */
    @DeleteMapping("/members/{username}/ignore")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unignore(@PathVariable String username, @AuthenticationPrincipal UserDetails principal) {
        ignoreService.unignore(users.requireUser(principal.getUsername()), username);
    }
}
