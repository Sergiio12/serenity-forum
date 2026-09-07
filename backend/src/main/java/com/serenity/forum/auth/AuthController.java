package com.serenity.forum.auth;

import com.serenity.forum.security.ClientIp;
import com.serenity.forum.security.LoginRateGuard;
import com.serenity.forum.user.SelfDto;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Authentication endpoints: register, login and current session.
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;
    private final LoginRateGuard rateGuard;

    public AuthController(AuthService authService, LoginRateGuard rateGuard) {
        this.authService = authService;
        this.rateGuard = rateGuard;
    }

    /**
     * Creates a new account.
     */
    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public AuthResponse register(@Valid @RequestBody RegisterRequest request, HttpServletRequest http) {
        rateGuard.checkRegister(ClientIp.of(http));
        return authService.register(request);
    }

    /**
     * Public live check so the registration form can warn about duplicated or
     * reserved usernames before submitting.
     */
    @GetMapping("/username-available")
    public UsernameAvailability usernameAvailable(@RequestParam String username) {
        return authService.usernameAvailability(username);
    }

    /**
     * Exchanges valid credentials for a session token.
     */
    @PostMapping("/login")
    public AuthResponse login(@Valid @RequestBody LoginRequest request, HttpServletRequest http) {
        rateGuard.checkLogin(ClientIp.of(http), request.identifier());
        return authService.login(request);
    }

    /**
     * Returns the representation of the authenticated member.
     */
    @GetMapping("/me")
    public SelfDto me(@AuthenticationPrincipal UserDetails principal) {
        return authService.currentUser(principal.getUsername());
    }

    /**
     * Changes the password of the logged-in member.
     */
    @PostMapping("/change-password")
    public ResponseEntity<Void> changePassword(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody ChangePasswordRequest request) {
        authService.changePassword(principal.getUsername(), request);
        return ResponseEntity.noContent().build();
    }
}
