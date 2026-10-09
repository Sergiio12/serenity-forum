package com.serenity.forum.user;

import com.serenity.forum.security.ClientIp;
import com.serenity.forum.security.LoginRateGuard;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Self-service account deletion (ADR 0018): ask to leave, change your mind.
 */
@RestController
@RequestMapping("/api/members/me/deletion")
public class AccountDeletionController {

    private final AccountDeletionService deletions;
    private final LoginRateGuard rateGuard;

    public AccountDeletionController(AccountDeletionService deletions, LoginRateGuard rateGuard) {
        this.deletions = deletions;
        this.rateGuard = rateGuard;
    }

    /**
     * Opens the request after proving the password. The attempt counts
     * against the login wall of this address and account, so a stolen
     * session cannot use the endpoint as a password oracle.
     */
    @PostMapping
    public SelfDto request(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody AccountDeletionRequest request, HttpServletRequest http) {
        rateGuard.checkLogin(ClientIp.of(http), principal.getUsername());
        return deletions.request(principal.getUsername(), request);
    }

    /** Cancels the pending request; the account was never touched. */
    @DeleteMapping
    public SelfDto cancel(@AuthenticationPrincipal UserDetails principal) {
        return deletions.cancel(principal.getUsername());
    }
}
