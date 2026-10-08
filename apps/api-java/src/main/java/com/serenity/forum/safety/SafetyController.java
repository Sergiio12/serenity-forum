package com.serenity.forum.safety;

import com.serenity.forum.common.PageResponse;
import com.serenity.forum.moderation.PermissionCatalog;
import com.serenity.forum.moderation.PermissionService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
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
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Safety queue for the team and lexicon administration. The queue is a
 * moderation console (staff with the reports permission); the lexicon is
 * configuration of the automoderation (administrators).
 */
@RestController
@RequestMapping("/api")
public class SafetyController {

    private final SafetySignalService safety;
    private final PermissionService permissions;

    public SafetyController(SafetySignalService safety, PermissionService permissions) {
        this.safety = safety;
        this.permissions = permissions;
    }

    /** The queue, open and strongest first; {@code ?status=open|reviewed} narrows it. */
    @GetMapping("/moderation/safety")
    public PageResponse<SafetySignalDto> queue(@AuthenticationPrincipal UserDetails principal,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        permissions.require(principal.getUsername(), PermissionCatalog.REPORTS);
        return safety.queue(status, page, size);
    }

    /** Counters for the console badge. */
    @GetMapping("/moderation/safety/overview")
    public SafetyOverviewDto overview(@AuthenticationPrincipal UserDetails principal) {
        permissions.require(principal.getUsername(), PermissionCatalog.REPORTS);
        return safety.overview();
    }

    /** Recent signals about one member. */
    @GetMapping("/moderation/safety/members/{username}")
    public List<SafetySignalDto> history(@PathVariable String username,
            @AuthenticationPrincipal UserDetails principal) {
        permissions.require(principal.getUsername(), PermissionCatalog.REPORTS);
        return safety.historyOf(username);
    }

    /** A person decided what to do with the signal. */
    @PostMapping("/moderation/safety/{key}/review")
    public SafetySignalDto review(@PathVariable String key, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody SafetyReviewRequest request) {
        permissions.require(principal.getUsername(), PermissionCatalog.REPORTS);
        return safety.review(key, principal.getUsername(), request);
    }

    @GetMapping("/admin/safety-terms")
    public List<SafetyTermDto> listTerms(@AuthenticationPrincipal UserDetails principal) {
        permissions.require(principal.getUsername(), PermissionCatalog.AUTOMOD);
        return safety.listTerms();
    }

    @PostMapping("/admin/safety-terms")
    @ResponseStatus(HttpStatus.CREATED)
    public SafetyTermDto createTerm(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody SafetyTermRequest request) {
        permissions.require(principal.getUsername(), PermissionCatalog.AUTOMOD);
        return safety.createTerm(principal.getUsername(), request);
    }

    @PutMapping("/admin/safety-terms/{id}/enabled")
    public SafetyTermDto setTermEnabled(@PathVariable long id, @AuthenticationPrincipal UserDetails principal,
            @RequestBody SafetyTermToggleRequest request) {
        permissions.require(principal.getUsername(), PermissionCatalog.AUTOMOD);
        return safety.setTermEnabled(principal.getUsername(), id, request.enabled());
    }

    @DeleteMapping("/admin/safety-terms/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void deleteTerm(@PathVariable long id, @AuthenticationPrincipal UserDetails principal) {
        permissions.require(principal.getUsername(), PermissionCatalog.AUTOMOD);
        safety.deleteTerm(principal.getUsername(), id);
    }
}
