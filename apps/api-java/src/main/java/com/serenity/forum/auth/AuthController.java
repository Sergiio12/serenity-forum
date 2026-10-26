package com.serenity.forum.auth;

import com.serenity.forum.mail.MailTokenRequest;
import com.serenity.forum.security.ClientIp;
import com.serenity.forum.security.LoginRateGuard;
import com.serenity.forum.security.StepUp;
import com.serenity.forum.user.SelfDto;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/**
 * Authentication endpoints: register, login and current session.
 */
@RestController
@RequestMapping("/api/auth")
public class AuthController {

    private final AuthService authService;
    private final LoginRateGuard rateGuard;
    private final PasswordResetService passwordReset;
    private final StepUpService stepUp;
    private final EmailChangeService emailChange;

    public AuthController(AuthService authService, LoginRateGuard rateGuard, PasswordResetService passwordReset,
            StepUpService stepUp, EmailChangeService emailChange) {
        this.authService = authService;
        this.rateGuard = rateGuard;
        this.passwordReset = passwordReset;
        this.stepUp = stepUp;
        this.emailChange = emailChange;
    }

    /**
     * Creates a new account.
     */
    @PostMapping("/register")
    public ResponseEntity<AuthResponse> register(@Valid @RequestBody RegisterRequest request,
            HttpServletRequest http) {
        rateGuard.checkRegister(ClientIp.of(http));
        AuthResponse response = authService.register(request, ClientIp.of(http));
        // 202: taken, but the mailbox decides (ADR 0035). 201: the session is open.
        return ResponseEntity.status(response.emailVerificationPending() ? HttpStatus.ACCEPTED : HttpStatus.CREATED)
                .body(response);
    }

    /**
     * "I forgot my password" (ADR 0036): always 202, whatever the identifier;
     * the mailbox, if there is one, gets the link.
     */
    @PostMapping("/password-reset")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public void requestPasswordReset(@Valid @RequestBody PasswordResetRequest request, HttpServletRequest http) {
        rateGuard.checkPasswordReset(ClientIp.of(http));
        passwordReset.request(request.identifier());
    }

    /** The link in the recovery mail: sets the new password and signs every device out. */
    @PostMapping("/password-reset/confirm")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void confirmPasswordReset(@Valid @RequestBody PasswordResetConfirmRequest request,
            HttpServletRequest http) {
        rateGuard.checkPasswordReset(ClientIp.of(http));
        passwordReset.confirm(request.token(), request.password());
    }

    /** The link in the verification mail: no session needed, the token is the proof. */
    @PostMapping("/verify-email")
    public AuthResponse verifyEmail(@Valid @RequestBody MailTokenRequest request, HttpServletRequest http) {
        rateGuard.checkRegister(ClientIp.of(http));
        return authService.verifyEmail(request.token());
    }

    /**
     * Public live check so the registration form can warn about duplicated or
     * reserved usernames before submitting.
     */
    @GetMapping("/username-available")
    public UsernameAvailability usernameAvailable(@RequestParam String username, HttpServletRequest http) {
        rateGuard.checkUsernameProbe(ClientIp.of(http));
        return authService.usernameAvailability(username);
    }

    /**
     * Exchanges valid credentials for a session token. With the TOTP second
     * factor active the answer is a short-lived challenge instead, and the
     * session only appears after /login/verify.
     */
    @PostMapping("/login")
    public AuthResponse login(@Valid @RequestBody LoginRequest request, HttpServletRequest http) {
        rateGuard.checkLogin(ClientIp.of(http), request.identifier());
        return authService.login(request, ClientIp.of(http));
    }

    /**
     * Second step of the login when the account uses a TOTP second factor.
     */
    @PostMapping("/login/verify")
    public AuthResponse verifySecondFactor(@Valid @RequestBody TotpVerifyRequest request, HttpServletRequest http) {
        rateGuard.checkLogin(ClientIp.of(http), request.challengeToken());
        return authService.verifySecondFactor(request, ClientIp.of(http));
    }

    /**
     * WebAuthn request options for answering the second factor with a passkey
     * (ADR 0043). Shares the sign-in budget: the challenge token is the key.
     */
    @PostMapping("/login/passkey/options")
    public Map<String, Object> passkeyOptions(@Valid @RequestBody PasskeyChallengeRequest request,
            HttpServletRequest http) {
        rateGuard.checkLogin(ClientIp.of(http), request.challengeToken());
        return authService.passkeyOptions(request.challengeToken());
    }

    /**
     * Second step of the login with a passkey assertion instead of a code.
     */
    @PostMapping("/login/passkey")
    public AuthResponse verifyPasskey(@Valid @RequestBody PasskeyAssertionRequest request, HttpServletRequest http) {
        rateGuard.checkLogin(ClientIp.of(http), request.challengeToken());
        return authService.verifyPasskey(request, ClientIp.of(http));
    }

    /**
     * Generates the TOTP secret for the caller (not active until confirmed).
     * Enrolling, confirming or retiring a second factor changes who can get
     * into the account, so the three steps ask for a recent proof of
     * credentials ({@code @StepUp}, S-74): a stolen session alone cannot
     * enrol an authenticator the owner does not hold.
     */
    @StepUp
    @PostMapping("/2fa/setup")
    public TotpSetupResponse setupTotp(@AuthenticationPrincipal UserDetails principal) {
        return authService.setupTotp(principal.getUsername());
    }

    /**
     * Activates the second factor after one valid code. The code guesses share
     * the sign-in budget of the address and account (S-26): a stolen session
     * must not be able to run through the six digits.
     */
    @StepUp
    @PostMapping("/2fa/enable")
    public void enableTotp(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody TotpCodeRequest request, HttpServletRequest http) {
        rateGuard.checkLogin(ClientIp.of(http), principal.getUsername());
        authService.enableTotp(principal.getUsername(), request.code());
    }

    /** Deactivates the second factor; the current code proves ownership. Same budget as above. */
    @StepUp
    @PostMapping("/2fa/disable")
    public void disableTotp(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody TotpCodeRequest request, HttpServletRequest http) {
        rateGuard.checkLogin(ClientIp.of(http), principal.getUsername());
        authService.disableTotp(principal.getUsername(), request.code());
    }

    /**
     * Returns the representation of the authenticated member.
     */
    @GetMapping("/me")
    public SelfDto me(@AuthenticationPrincipal UserDetails principal) {
        return authService.currentUser(principal.getUsername());
    }

    /**
     * Changes the password of the logged-in member and returns a fresh
     * session: every other device is signed out by the token rotation.
     */
    @PostMapping("/change-password")
    public AuthResponse changePassword(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody ChangePasswordRequest request, HttpServletRequest http) {
        // The current password is a credential proof: its guesses count
        // against the sign-in budget of this address and account (S-26).
        rateGuard.checkLogin(ClientIp.of(http), principal.getUsername());
        authService.changePassword(principal.getUsername(), request);
        return authService.issueSessionAfterPasswordChange(principal.getUsername());
    }

    /**
     * Moves the account to another mailbox (ADR 0046): the password proves
     * the request, the new address confirms itself through the link it gets,
     * the old one is told. 202 with {@code pending=true} while the link is
     * out; 200 with {@code pending=false} when the forum has no mail and the
     * change applied at once.
     */
    @PostMapping("/change-email")
    public ResponseEntity<EmailChangeResponse> changeEmail(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody ChangeEmailRequest request, HttpServletRequest http) {
        rateGuard.checkLogin(ClientIp.of(http), principal.getUsername());
        EmailChangeResponse response = emailChange.request(principal.getUsername(), request.currentPassword(),
                request.newEmail());
        return ResponseEntity.status(response.pending() ? HttpStatus.ACCEPTED : HttpStatus.OK).body(response);
    }

    /** The link mailed to the new address: no session needed, the token is the proof. */
    @PostMapping("/change-email/confirm")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void confirmEmailChange(@Valid @RequestBody MailTokenRequest request, HttpServletRequest http) {
        rateGuard.checkRegister(ClientIp.of(http));
        emailChange.confirm(request.token());
    }

    /**
     * Re-proves the credentials of this session with the password (S-56): the
     * answer is a token issued now, which the {@code @StepUp} gate accepts for
     * ten minutes. Other sessions are untouched.
     */
    @PostMapping("/reauth")
    public AuthResponse reauth(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody ReauthRequest request, HttpServletRequest http) {
        rateGuard.checkLogin(ClientIp.of(http), principal.getUsername());
        return stepUp.withPassword(principal.getUsername(), request.password(), remembered(http));
    }

    /** WebAuthn request options to re-prove the credentials with one of the member's keys. */
    @PostMapping("/reauth/passkey/options")
    public Map<String, Object> reauthPasskeyOptions(@AuthenticationPrincipal UserDetails principal,
            HttpServletRequest http) {
        rateGuard.checkLogin(ClientIp.of(http), principal.getUsername());
        return stepUp.passkeyOptions(principal.getUsername());
    }

    /** Same as {@link #reauth}, answered with a passkey assertion. */
    @PostMapping("/reauth/passkey")
    public AuthResponse reauthPasskey(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody ReauthPasskeyRequest request, HttpServletRequest http) {
        rateGuard.checkLogin(ClientIp.of(http), principal.getUsername());
        return stepUp.withPasskey(principal.getUsername(), request.credential(), remembered(http));
    }

    private static boolean remembered(HttpServletRequest http) {
        return Boolean.TRUE.equals(http.getAttribute(StepUp.REMEMBERED_ATTRIBUTE));
    }

    /**
     * Closes the session on EVERY device, this one included. The current
     * token dies with the rotation, so the response is only an
     * acknowledgement: the SPA then sends the member back to the login.
     */
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PostMapping("/logout-sessions")
    public void revokeAllSessions(@AuthenticationPrincipal UserDetails principal) {
        authService.revokeSessions(principal.getUsername());
    }

    /**
     * Closes the session on every OTHER device and answers with a fresh token
     * for this one. Unlike {@link #revokeAllSessions} the caller stays signed
     * in, so a recent proof of credentials is required (S-59): with an old
     * token the answer is {@code 403 step-up-required} and the SPA asks for
     * the password or the passkey first.
     */
    @StepUp
    @PostMapping("/logout-others")
    public AuthResponse revokeOtherSessions(@AuthenticationPrincipal UserDetails principal,
            HttpServletRequest http) {
        return authService.revokeOtherSessions(principal.getUsername(), remembered(http));
    }
}
