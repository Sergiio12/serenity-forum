package com.serenity.forum.auth;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Administrator-only rescue of a member locked out of the second factor
 * (ADR 0037). Lives under the admin console prefix so the staff perimeter
 * and {@code StaffPerimeterTest} cover it like every other console route.
 */
@RestController
@RequestMapping("/api/admin/users")
public class SecondFactorRecoveryController {

    private final SecondFactorRecoveryService recovery;

    public SecondFactorRecoveryController(SecondFactorRecoveryService recovery) {
        this.recovery = recovery;
    }

    /** Clears the TOTP of one member; 204, and their sessions are gone. */
    @DeleteMapping("/{username}/second-factor")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void reset(@PathVariable String username, @AuthenticationPrincipal UserDetails principal) {
        recovery.reset(username, principal.getUsername());
    }
}
