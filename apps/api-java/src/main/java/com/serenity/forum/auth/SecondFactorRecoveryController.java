package com.serenity.forum.auth;

import com.serenity.forum.moderation.PermissionCatalog;
import com.serenity.forum.moderation.PermissionService;
import com.serenity.forum.security.StepUp;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Administrator-only rescue of a member locked out of the second factor
 * (ADR 0037) and the second-factor coverage of the team (B-83). Lives under
 * the admin console prefix so the staff perimeter and
 * {@code StaffPerimeterTest} cover it like every other console route.
 */
@RestController
@RequestMapping("/api/admin/users")
public class SecondFactorRecoveryController {

    private final SecondFactorRecoveryService recovery;
    private final TeamSecondFactorService coverage;
    private final PermissionService permissions;
    private final EmailChangeService emailChange;

    public SecondFactorRecoveryController(SecondFactorRecoveryService recovery, TeamSecondFactorService coverage,
            PermissionService permissions, EmailChangeService emailChange) {
        this.recovery = recovery;
        this.coverage = coverage;
        this.permissions = permissions;
        this.emailChange = emailChange;
    }

    /**
     * Who holds permissions and what protects their account, most exposed
     * first. Permission {@code admin.audit}, like the security trail.
     */
    @GetMapping("/second-factor")
    public List<TeamSecondFactorDto> coverage(@AuthenticationPrincipal UserDetails principal) {
        permissions.require(principal.getUsername(), PermissionCatalog.SECURITY_AUDIT);
        return coverage.overview();
    }

    /**
     * Sends one member the link that moves the account to another mailbox
     * (ADR 0046), for whoever lost the old one; 202, nothing changes until
     * the new address opens it. Administrators only, with a fresh password.
     */
    @PutMapping("/{username}/email")
    @StepUp
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void changeEmail(@PathVariable String username, @Valid @RequestBody StaffEmailChangeRequest request,
            @AuthenticationPrincipal UserDetails principal) {
        emailChange.requestByStaff(principal.getUsername(), username, request.email(), request.reason());
    }

    /** Clears the TOTP of one member; 204, and their sessions are gone. */
    @DeleteMapping("/{username}/second-factor")
    @StepUp
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void reset(@PathVariable String username, @AuthenticationPrincipal UserDetails principal) {
        recovery.reset(username, principal.getUsername());
    }
}
