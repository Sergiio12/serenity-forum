package com.serenity.forum.automod;

import java.util.List;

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
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.serenity.forum.moderation.PermissionCatalog;
import com.serenity.forum.moderation.PermissionService;

import jakarta.validation.Valid;

/**
 * Administration of the automoderation ruleset: what gets held for review and
 * what is refused outright before it reaches the community.
 */
@RestController
@RequestMapping("/api/admin/word-filters")
public class WordFilterController {

    private final WordFilterService wordFilters;
    private final PermissionService permissions;

    public WordFilterController(WordFilterService wordFilters, PermissionService permissions) {
        this.wordFilters = wordFilters;
        this.permissions = permissions;
    }

    /**
     * Lists every rule with its hit counter. Administrators only.
     */
    @GetMapping
    public List<WordFilterDto> list(@AuthenticationPrincipal UserDetails principal) {
        permissions.require(principal.getUsername(), PermissionCatalog.AUTOMOD);
        return wordFilters.list();
    }

    /**
     * Creates a rule. Administrators only.
     */
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public WordFilterDto create(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody WordFilterRequest request) {
        permissions.require(principal.getUsername(), PermissionCatalog.AUTOMOD);
        return wordFilters.create(principal.getUsername(), request);
    }

    /**
     * Switches a rule on or off. Administrators only.
     */
    @PutMapping("/{id}/enabled")
    public WordFilterDto setEnabled(@PathVariable long id, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody WordFilterToggleRequest request) {
        permissions.require(principal.getUsername(), PermissionCatalog.AUTOMOD);
        return wordFilters.setEnabled(principal.getUsername(), id, request.enabled());
    }

    /**
     * Removes a rule. Administrators only.
     */
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable long id, @AuthenticationPrincipal UserDetails principal) {
        permissions.require(principal.getUsername(), PermissionCatalog.AUTOMOD);
        wordFilters.delete(principal.getUsername(), id);
    }
}
