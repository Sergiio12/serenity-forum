package com.serenity.forum.auth;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.access.InviteCode;
import com.serenity.forum.access.InviteService;
import com.serenity.forum.common.ConflictException;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.Role;
import com.serenity.forum.user.SelfDto;
import com.serenity.forum.user.UserMapper;
import com.serenity.forum.siteconfig.SiteConfigService;
import com.serenity.forum.user.UserRepository;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.serenity.forum.security.TotpService;
import com.serenity.forum.user.UserLoginIpRepository;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Handles account registration, login and current-user lookups.
 */
@Service
public class AuthService {

    /**
     * Handles that would impersonate the forum team or the infrastructure and
     * therefore can never be registered, even when they are free.
     */
    private static final Set<String> RESERVED_USERNAMES = Set.of(
            "staff", "moderacion", "moderador", "moderation", "moderator", "administracion",
            "administrador", "administrator", "serenity", "soporte", "support", "system",
            "root", "foro", "equipo");

    /** The same shape the registration endpoint validates. */
    private static final String USERNAME_REGEX = "^[A-Za-z0-9_]{3,20}$";

    /**
     * Hash compared against when the identifier matches no account, so an
     * unknown member costs exactly the same work —and the same milliseconds—
     * as a known one. Without it the response time alone says which emails are
     * registered: verifying a password is hundreds of milliseconds, looking one
     * up and giving up is under ten. Made at start-up by the configured encoder,
     * so it always carries the same cost as a real hash: a constant made with a
     * lower cost would have given the difference back.
     */
    private final String timingMitigationHash;

    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final UserMapper userMapper;
    private final SiteConfigService siteConfig;
    private final InviteService invites;
    private final AuditService audit;
    private final TotpService totp;
    private final UserLoginIpRepository loginIps;
    private final EmailVerificationService emailVerification;
    private final AccountSecurityMailer securityMail;
    private final SessionRevoker sessions;
    private final PasskeyService passkeys;
    private final NewAddressAlert newAddress;

    /**
     * Short-lived second-factor challenges (TOTP or passkey enabled): the
     * password was right but the session is not issued until the code or the
     * key assertion arrives. In-memory on purpose: a restart simply asks for
     * the password again. {@code passkeyChallenge} is the WebAuthn challenge
     * handed out by /login/passkey/options, null until asked for.
     */
    private record Challenge(String username, Instant expiresAt, String passwordAdvice, byte[] passkeyChallenge) {
        Challenge withPasskeyChallenge(byte[] bytes) {
            return new Challenge(username, expiresAt, passwordAdvice, bytes);
        }
    }

    private final Map<String, Challenge> challenges = new ConcurrentHashMap<>();

    private final SecureRandom random = new SecureRandom();

    @java.lang.SuppressWarnings("checkstyle:ParameterNumber")
    public AuthService(UserRepository userRepository, PasswordEncoder passwordEncoder, JwtService jwtService,
            UserMapper userMapper, SiteConfigService siteConfig, InviteService invites, AuditService audit,
            TotpService totp, UserLoginIpRepository loginIps, EmailVerificationService emailVerification,
            AccountSecurityMailer securityMail, SessionRevoker sessions, PasskeyService passkeys,
            NewAddressAlert newAddress) {
        this.sessions = sessions;
        this.newAddress = newAddress;
        this.passkeys = passkeys;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.userMapper = userMapper;
        this.siteConfig = siteConfig;
        this.invites = invites;
        this.audit = audit;
        this.totp = totp;
        this.loginIps = loginIps;
        this.emailVerification = emailVerification;
        this.securityMail = securityMail;
        this.timingMitigationHash = passwordEncoder.encode(UUID.randomUUID().toString());
    }

    /** Remembers that this account signed in from this address. */
    private void recordLoginAddress(String username, String clientIp) {
        if (clientIp != null && !clientIp.isBlank()) {
            loginIps.save(new com.serenity.forum.user.UserLoginIp(username, clientIp, Instant.now()));
        }
    }

    /**
     * Creates a new member account and returns its session token.
     *
     * <p>The first account of an empty forum is its administrator. A deployment
     * without demo data ({@code seed-demo-data: false}, the production profile)
     * starts with no accounts at all, and every administrative action —creating
     * the boards, closing the registration, promoting the staff— requires one;
     * whoever installs the forum registers first, from the same form as
     * everyone else, and gets it. The window closes with that first row: from
     * the second account on, roles only change through the administration.
     * The audit trail records which account was born this way.</p>
     */
    @Transactional
    public AuthResponse register(RegisterRequest request, String clientIp) {
        if (!siteConfig.registrationOpen()) {
            throw new BadRequestException("El registro está cerrado temporalmente. Vuelve a intentarlo más tarde.");
        }
        PasswordPolicy.require(request.password(), request.username(), request.email());
        boolean inviteRequired = siteConfig.isPrivate();
        InviteCode invite = inviteRequired ? invites.requireUsable(request.inviteCode()) : null;
        if (userRepository.existsByUsernameIgnoreCase(request.username())) {
            throw new ConflictException("Ese nombre de usuario ya está en uso.");
        }
        if (isReserved(request.username())) {
            throw new ConflictException("Ese nombre de usuario está reservado para el equipo.");
        }
        boolean verifying = emailVerification.required();
        // Hashed before the address is looked up: with the uniform answer the
        // two branches must also cost the same, or a quicker 202 would say what
        // the 409 used to say (S-20). Without verification the 409 is explicit
        // anyway and the hash is only computed for an account that gets created.
        String passwordHash = verifying ? passwordEncoder.encode(request.password()) : null;
        if (userRepository.existsByEmailIgnoreCase(request.email())) {
            if (!verifying) {
                throw new ConflictException("Ese correo electrónico ya está registrado.");
            }
            // Same answer as a fresh sign-up (S-18): the mailbox, not the form,
            // tells its owner that the address already has an account.
            userRepository.findByUsernameIgnoreCaseOrEmailIgnoreCase(request.email(), request.email())
                    .ifPresent(emailVerification::notifyExistingAccount);
            audit.record(request.username(), "register_existing_email",
                    "Alta con una dirección ya registrada; aviso enviado a su dueño, ninguna cuenta creada");
            return AuthResponse.pendingEmail();
        }
        boolean founder = userRepository.count() == 0;
        ForumUser user = new ForumUser();
        user.setUsername(request.username());
        user.setEmail(request.email());
        user.setPasswordHash(passwordHash != null ? passwordHash : passwordEncoder.encode(request.password()));
        user.setRole(founder ? Role.ADMIN : Role.MEMBER);
        user.setCreatedAt(Instant.now());
        user.setLastSeenAt(Instant.now());
        user.setLastIp(clientIp);
        user.setEmailVerifiedAt(verifying ? null : Instant.now());
        ForumUser saved = userRepository.save(user);
        if (invite != null) {
            invites.consume(invite, saved.getUsername());
        }
        audit.record(saved.getUsername(), "register", (founder
                ? "Cuenta creada como administradora: primera cuenta de un foro vacío"
                : inviteRequired ? "Cuenta creada con invitación" : "Cuenta creada (registro abierto)")
                + (verifying ? "; pendiente de confirmar el correo" : ""));
        if (verifying) {
            // A refused mail rolls the whole sign-up back: nothing pending is left behind.
            emailVerification.sendLink(saved);
            return AuthResponse.pendingEmail();
        }
        return new AuthResponse(jwtService.generateToken(saved.getUsername(), saved.getRole().name(),
                saved.getTokenVersion()), userMapper.toSelf(saved));
    }

    /**
     * The link in the verification mail (ADR 0035): confirms the address and
     * opens the first session, so the person lands inside the forum.
     */
    public AuthResponse verifyEmail(String token) {
        ForumUser user = emailVerification.verify(token);
        return new AuthResponse(jwtService.generateToken(user.getUsername(), user.getRole().name(),
                user.getTokenVersion()), userMapper.toSelf(user));
    }

    /**
     * Verifies the credentials and returns a session token.
     *
     * <p>Deliberately not transactional: verifying a password costs a full
     * BCrypt run, and holding a pooled connection through those tens of
     * milliseconds would let a handful of concurrent logins starve every other
     * request of the application. The lookups and the bookkeeping writes below
     * are independent, and each runs in its own transaction.</p>
     */
    public AuthResponse login(LoginRequest request, String clientIp) {
        try {
            ForumUser user = userRepository
                    .findByUsernameIgnoreCaseOrEmailIgnoreCase(request.identifier(), request.identifier())
                    .orElse(null);
            String storedHash = user == null ? timingMitigationHash : user.getPasswordHash();
            boolean passwordMatches = passwordEncoder.matches(request.password(), storedHash);
            // One single rejection for every failure: the answer never says
            // whether the account exists, was deleted or simply got the
            // password wrong.
            if (!passwordMatches || user == null || user.isDeleted()) {
                throw new BadCredentialsException("Credenciales incorrectas.");
            }
            if (!user.isEmailVerified()) {
                // Right password, unopened link: send it again and say so (ADR 0035).
                emailVerification.resendLink(user);
                throw new EmailUnverifiedException();
            }
            rehashIfWeaker(user, request.password(), storedHash);
            // The only moment the clear password is at hand: the advice is
            // computed here and never stored, logged or audited.
            String advice = PasswordPolicy.advice(request.password(), user.getUsername(), user.getEmail());
            boolean passkeyFactor = passkeys.hasAny(user);
            if (user.isTotpEnabled() || passkeyFactor) {
                if (!user.isTotpEnabled() || request.totp() == null || request.totp().isBlank()) {
                    return secondFactorChallenge(user, advice, passkeyFactor);
                }
                if (!totp.verifyOnce(user.getUsername(), user.getTotpSecret(), request.totp())) {
                    throw new BadCredentialsException("Código de segundo factor incorrecto.");
                }
            }
            recordSuccessfulAccess(user, clientIp);
            return new AuthResponse(jwtService.generateToken(user.getUsername(), user.getRole().name(),
                    user.getTokenVersion(), request.rememberMe()), userMapper.toSelf(user), advice);
        } catch (BadCredentialsException rejected) {
            audit.record(request.identifier(), "login_failed", "Intento de acceso con credenciales rechazadas.");
            throw rejected;
        }
    }

    /**
     * Replaces a hash made with a lower cost than the one configured now, the
     * only moment the clear password is at hand. This is how raising
     * {@code password-cost} reaches the accounts that already exist, one
     * sign-in at a time, without a migration that could not compute it.
     */
    private void rehashIfWeaker(ForumUser user, String password, String storedHash) {
        if (passwordEncoder.upgradeEncoding(storedHash)) {
            user.setPasswordHash(passwordEncoder.encode(password));
            userRepository.save(user);
        }
    }

    /**
     * Stamps a completed sign-in: presence, address of the access and its
     * history. Called only once every factor passed, so an interrupted second
     * factor leaves no trace of an access that never happened.
     */
    private void recordSuccessfulAccess(ForumUser user, String clientIp) {
        newAddress.check(user, clientIp);
        user.setLastSeenAt(Instant.now());
        user.setLastIp(clientIp);
        userRepository.save(user);
        recordLoginAddress(user.getUsername(), clientIp);
    }

    /**
     * Live availability check used by the registration form while typing: the
     * username is the member's unique public identity and never repeats.
     */
    public UsernameAvailability usernameAvailability(String username) {
        String normalized = username == null ? "" : username.trim();
        if (!normalized.matches(USERNAME_REGEX)) {
            return new UsernameAvailability(false,
                    "Usa entre 3 y 20 letras, números o guion bajo, sin espacios ni acentos.");
        }
        if (isReserved(normalized)) {
            return new UsernameAvailability(false, "Ese nombre de usuario está reservado para el equipo.");
        }
        if (userRepository.existsByUsernameIgnoreCase(normalized)) {
            return new UsernameAvailability(false, "Ese nombre de usuario ya está en uso.");
        }
        return new UsernameAvailability(true, "Nombre de usuario disponible.");
    }

    private static boolean isReserved(String username) {
        return RESERVED_USERNAMES.contains(username.toLowerCase(Locale.ROOT));
    }

    /**
     * Loads the representation of the currently authenticated member. The
     * "last seen" stamp is not written here: the authentication filter already
     * refreshes it on every authenticated request.
     */
    @Transactional
    public SelfDto currentUser(String username) {
        return userMapper.toSelf(requireUser(username));
    }

    /**
     * Issues the short-lived, single-use token that the second factor step
     * exchanges for the session once the code is verified.
     */
    private AuthResponse secondFactorChallenge(ForumUser user, String passwordAdvice, boolean passkeyFactor) {
        purgeExpiredChallenges();
        String challengeToken = java.util.UUID.randomUUID().toString();
        challenges.put(challengeToken,
                new Challenge(user.getUsername(), Instant.now().plusSeconds(180), passwordAdvice, null));
        return AuthResponse.challenge(challengeToken,
                new AuthResponse.SecondFactor(user.isTotpEnabled(), passkeyFactor));
    }

    /**
     * WebAuthn options for answering a pending challenge with a passkey
     * (ADR 0043). The challenge token stays valid: the person may still type
     * the code instead. Asking again replaces the previous WebAuthn challenge.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> passkeyOptions(String challengeToken) {
        purgeExpiredChallenges();
        Challenge challenge = challenges.get(challengeToken);
        if (challenge == null) {
            throw new BadRequestException("El desafío del segundo factor caducó; vuelve a entrar.");
        }
        ForumUser user = requireUser(challenge.username());
        if (!passkeys.hasAny(user)) {
            throw new BadRequestException("Esa cuenta no tiene llaves de acceso.");
        }
        byte[] bytes = passkeys.newChallenge();
        challenges.put(challengeToken, challenge.withPasskeyChallenge(bytes));
        return passkeys.requestOptions(user, bytes);
    }

    /**
     * Exchanges a second-factor challenge plus a passkey assertion for the
     * session. Single use like the code path: a refused key burns the
     * challenge and the person starts again from the password.
     */
    @Transactional
    public AuthResponse verifyPasskey(PasskeyAssertionRequest request, String clientIp) {
        purgeExpiredChallenges();
        Challenge challenge = challenges.remove(request.challengeToken());
        if (challenge == null || challenge.passkeyChallenge() == null) {
            throw new BadRequestException("El desafío del segundo factor caducó; vuelve a entrar.");
        }
        ForumUser user = requireUser(challenge.username());
        if (passkeys.verifyAssertion(user, challenge.passkeyChallenge(), request.credential()).isEmpty()) {
            audit.record(challenge.username(), "login_failed",
                    "Llave de acceso rechazada tras una contraseña correcta.");
            throw new BadCredentialsException("La llave de acceso no se pudo verificar.");
        }
        recordSuccessfulAccess(user, clientIp);
        return new AuthResponse(jwtService.generateToken(user.getUsername(), user.getRole().name(),
                user.getTokenVersion(), false), userMapper.toSelf(user), challenge.passwordAdvice());
    }

    private void purgeExpiredChallenges() {
        Instant now = Instant.now();
        challenges.entrySet().removeIf(entry -> entry.getValue().expiresAt().isBefore(now));
    }

    /**
     * Exchanges a second-factor challenge plus its six-digit code for the
     * session. The challenge is single use and short-lived.
     */
    @Transactional
    public AuthResponse verifySecondFactor(TotpVerifyRequest request, String clientIp) {
        purgeExpiredChallenges();
        Challenge challenge = challenges.remove(request.challengeToken());
        if (challenge == null || challenge.expiresAt().isBefore(Instant.now())) {
            throw new BadRequestException("El desafío del segundo factor caducó; vuelve a entrar.");
        }
        ForumUser user = requireUser(challenge.username());
        if (!user.isTotpEnabled()
                || !totp.verifyOnce(challenge.username(), user.getTotpSecret(), request.code())) {
            // A wrong code is a rejected sign-in like any other: the security
            // trail has to show the attempt even though the password was right.
            audit.record(challenge.username(), "login_failed",
                    "Segundo factor rechazado tras una contraseña correcta.");
            throw new BadCredentialsException("Código de segundo factor incorrecto.");
        }
        recordSuccessfulAccess(user, clientIp);
        return new AuthResponse(jwtService.generateToken(user.getUsername(), user.getRole().name(),
                user.getTokenVersion(), false), userMapper.toSelf(user), challenge.passwordAdvice());
    }

    /**
     * Generates (or regenerates) the TOTP secret of the caller. The factor is
     * not active until the member confirms one valid code.
     */
    @Transactional
    public com.serenity.forum.auth.TotpSetupResponse setupTotp(String username) {
        ForumUser user = requireUser(username);
        if (user.isTotpEnabled()) {
            throw new ConflictException("El segundo factor ya está activo; desactívalo antes de reconfigurarlo.");
        }
        String secret = totp.newSecret();
        user.setTotpSecret(secret);
        userRepository.save(user);
        return new TotpSetupResponse(secret, totp.otpauthUri(username, secret));
    }

    /** Activates the second factor after checking one valid code. */
    @Transactional
    public void enableTotp(String username, String code) {
        ForumUser user = requireUser(username);
        if (user.isTotpEnabled()) {
            return;
        }
        if (!totp.verify(user.getTotpSecret(), code)) {
            throw new BadRequestException("El código no coincide; comprueba la hora o vuelve a generarlo.");
        }
        user.setTotpEnabled(true);
        userRepository.save(user);
        audit.record(username, "totp_enabled", "Segundo factor (TOTP) activado.");
        securityMail.tell(user, AccountSecurityMailer.Event.TOTP_ENABLED, null);
    }

    /** Deactivates the second factor; the current code proves it is the owner. */
    @Transactional
    public void disableTotp(String username, String code) {
        ForumUser user = requireUser(username);
        if (!user.isTotpEnabled()) {
            return;
        }
        if (!totp.verify(user.getTotpSecret(), code)) {
            throw new BadRequestException("Código incorrecto; el segundo factor sigue activo.");
        }
        user.setTotpEnabled(false);
        user.setTotpSecret(null);
        userRepository.save(user);
        audit.record(username, "totp_disabled", "Segundo factor (TOTP) desactivado.");
        securityMail.tell(user, AccountSecurityMailer.Event.TOTP_DISABLED, null);
    }

    /**
     * Issues a fresh session for the caller after the password change so the
     * current device keeps its place while every other session is revoked.
     */
    @Transactional(readOnly = true)
    public AuthResponse issueSessionAfterPasswordChange(String username) {
        ForumUser user = requireUser(username);
        return new AuthResponse(jwtService.generateToken(user.getUsername(), user.getRole().name(),
                user.getTokenVersion()), userMapper.toSelf(user));
    }

    /**
     * Changes the password of the logged-in member after verifying the
     * current one.
     */
    @Transactional
    public void changePassword(String username, ChangePasswordRequest request) {
        ForumUser user = requireUserForUpdate(username);
        if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
            throw new BadRequestException("La contraseña actual no es correcta.");
        }
        PasswordPolicy.require(request.newPassword(), user.getUsername(), user.getEmail());
        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        // Every previously issued session dies here; the caller receives a
        // fresh token so the current device stays signed in.
        sessions.revokeAll(user);
        userRepository.save(user);
        audit.record(username, "password_changed",
                "La contraseña se actualizó; las demás sesiones quedaron invalidadas.");
        securityMail.tell(user, AccountSecurityMailer.Event.PASSWORD_CHANGED, null);
    }

    /**
     * Signs the member out of EVERY device: a token version bump on the spot
     * makes every previously issued JWT die on its first next use, without
     * needing to know any password. Nothing is returned — the caller then
     * points the member at the login. Recorded so the security trail shows
     * deliberate mass revocations.
     */
    @Transactional
    public void revokeSessions(String username) {
        ForumUser user = requireUserForUpdate(username);
        sessions.revokeAll(user);
        userRepository.save(user);
        audit.record(username, "sessions_revoked",
                "El miembro cerró la sesión en todos los dispositivos.");
    }

    /**
     * Signs the member out of every OTHER device and keeps this one: the
     * token version bump kills every token issued so far and the caller
     * receives a fresh one, remembered or not as the current session was.
     * Because the caller keeps a live session, the controller demands a
     * recent proof of credentials ({@code @StepUp}): a stolen token alone
     * cannot use this to evict the owner and stay (S-59).
     */
    @Transactional
    public AuthResponse revokeOtherSessions(String username, boolean remembered) {
        ForumUser user = requireUserForUpdate(username);
        sessions.revokeAll(user);
        userRepository.save(user);
        audit.record(username, "sessions_revoked_others",
                "El miembro cerró la sesión en los demás dispositivos y conservó esta.");
        return new AuthResponse(jwtService.generateToken(user.getUsername(), user.getRole().name(),
                user.getTokenVersion(), remembered), userMapper.toSelf(user));
    }

    /**
     * Loads a member entity by username or fails with a 404.
     */
    @Transactional(readOnly = true)
    public ForumUser requireUser(String username) {
        return userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
    }

    /**
     * The member's row locked for the transaction: the token version is a
     * counter, and two revocations at the same instant (a password change on
     * one device, «close the other sessions» on another) must not read the
     * same value and leave a token alive that both meant to kill (ADR 0045).
     */
    private ForumUser requireUserForUpdate(String username) {
        return userRepository.findByUsernameForUpdate(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
    }
}
