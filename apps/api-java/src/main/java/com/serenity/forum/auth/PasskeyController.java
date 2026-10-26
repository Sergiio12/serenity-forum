package com.serenity.forum.auth;

import com.serenity.forum.security.ClientIp;
import com.serenity.forum.security.LoginRateGuard;
import com.serenity.forum.security.StepUp;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserRepository;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * A member's passkeys (ADR 0043): list, register and retire. Signing in with
 * one lives next to the other second factor in {@link AuthController}.
 */
@RestController
@RequestMapping("/api/auth/passkeys")
public class PasskeyController {

    private final PasskeyService passkeys;
    private final UserRepository users;
    private final LoginRateGuard rateGuard;

    public PasskeyController(PasskeyService passkeys, UserRepository users, LoginRateGuard rateGuard) {
        this.passkeys = passkeys;
        this.users = users;
        this.rateGuard = rateGuard;
    }

    @GetMapping
    public List<PasskeyDto> list(@AuthenticationPrincipal UserDetails principal) {
        return passkeys.list(user(principal));
    }

    /**
     * Creation options for {@code navigator.credentials.create()}; valid for
     * five minutes. Adding a key is adding a way into the account: options
     * and registration ask for a recent proof of credentials (S-74).
     */
    @StepUp
    @PostMapping("/options")
    public Map<String, Object> options(@AuthenticationPrincipal UserDetails principal) {
        return passkeys.creationOptions(user(principal));
    }

    @StepUp
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public PasskeyDto register(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody PasskeyRegistrationRequest request) {
        return passkeys.register(user(principal), request);
    }

    /**
     * Retires a key. The password proves it is the owner (not a stolen
     * session) and its guesses share the sign-in budget (S-26). That proof
     * travels with every call, so this one needs no {@code @StepUp}: asking
     * for the password twice in a row would add nothing (S-74).
     */
    @DeleteMapping("/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(@AuthenticationPrincipal UserDetails principal, @PathVariable Long id,
            @Valid @RequestBody PasskeyRemovalRequest request, HttpServletRequest http) {
        rateGuard.checkLogin(ClientIp.of(http), principal.getUsername());
        passkeys.remove(user(principal), id, request.currentPassword());
    }

    private ForumUser user(UserDetails principal) {
        return users.findByUsername(principal.getUsername()).orElseThrow();
    }
}
