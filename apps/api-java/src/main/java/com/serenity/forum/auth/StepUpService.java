package com.serenity.forum.auth;

import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.UserMapper;
import com.serenity.forum.user.UserRepository;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Re-authentication of an open session (S-56, ADR 0044): the person proves
 * the credentials again —password or passkey— and receives a token issued
 * now, which is what the {@code @StepUp} gate measures. The token version
 * does not move: other devices stay signed in, nothing is revoked, the only
 * change is the {@code iat} of this session.
 */
@Service
public class StepUpService {

    private static final long CHALLENGE_SECONDS = 300;

    /** Passkey challenges handed out to signed-in members, by username. */
    private record PendingChallenge(byte[] challenge, Instant expiresAt) {
    }

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwt;
    private final UserMapper userMapper;
    private final PasskeyService passkeys;
    private final AuditService audit;
    private final Map<String, PendingChallenge> pending = new ConcurrentHashMap<>();

    public StepUpService(UserRepository users, PasswordEncoder passwordEncoder, JwtService jwt,
            UserMapper userMapper, PasskeyService passkeys, AuditService audit) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.jwt = jwt;
        this.userMapper = userMapper;
        this.passkeys = passkeys;
        this.audit = audit;
    }

    /** The password again: a wrong one is a rejected credential (401), counted by the sign-in budget. */
    @Transactional(readOnly = true)
    public AuthResponse withPassword(String username, String password, boolean remembered) {
        ForumUser user = requireUser(username);
        if (!passwordEncoder.matches(password, user.getPasswordHash())) {
            audit.record(username, "login_failed", "Contraseña rechazada al confirmar la identidad.");
            throw new BadCredentialsException("Contraseña incorrecta.");
        }
        return reissue(user, remembered, "contraseña");
    }

    /** WebAuthn request options for the member's own keys; the challenge lives five minutes. */
    @Transactional(readOnly = true)
    public Map<String, Object> passkeyOptions(String username) {
        ForumUser user = requireUser(username);
        if (!passkeys.hasAny(user)) {
            throw new BadRequestException("Esta cuenta no tiene llaves de acceso.");
        }
        purgeExpired();
        byte[] challenge = passkeys.newChallenge();
        pending.put(username, new PendingChallenge(challenge, Instant.now().plusSeconds(CHALLENGE_SECONDS)));
        return passkeys.requestOptions(user, challenge);
    }

    /** The assertion for the pending challenge; single use, like the sign-in path. */
    @Transactional
    public AuthResponse withPasskey(String username, PasskeyAssertionRequest.Credential credential,
            boolean remembered) {
        purgeExpired();
        PendingChallenge challenge = pending.remove(username);
        if (challenge == null) {
            throw new BadRequestException("El desafío de la llave caducó; pide otro.");
        }
        ForumUser user = requireUser(username);
        if (passkeys.verifyAssertion(user, challenge.challenge(), credential).isEmpty()) {
            throw new BadCredentialsException("La llave de acceso no se pudo verificar.");
        }
        return reissue(user, remembered, "llave de acceso");
    }

    private AuthResponse reissue(ForumUser user, boolean remembered, String how) {
        audit.record(user.getUsername(), "step_up", "Identidad confirmada con " + how
                + " para una acción sensible.");
        return new AuthResponse(jwt.generateToken(user.getUsername(), user.getRole().name(), user.getTokenVersion(),
                remembered), userMapper.toSelf(user));
    }

    private ForumUser requireUser(String username) {
        return users.findByUsername(username).orElseThrow(() -> new NotFoundException("Usuario", username));
    }

    private void purgeExpired() {
        Instant now = Instant.now();
        pending.entrySet().removeIf(entry -> entry.getValue().expiresAt().isBefore(now));
    }
}
