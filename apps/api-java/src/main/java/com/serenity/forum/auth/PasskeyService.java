package com.serenity.forum.auth;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.security.webauthn.CoseKey;
import com.serenity.forum.security.webauthn.WebAuthnException;
import com.serenity.forum.security.webauthn.WebAuthnVerifier;
import com.serenity.forum.siteconfig.SiteConfigService;
import com.serenity.forum.user.ForumUser;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.ByteBuffer;
import java.security.SecureRandom;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Passkeys as a second factor (B-82, ADR 0043): registering them from the
 * settings, listing and retiring them, and checking one during a sign-in.
 * The ceremonies themselves are {@link WebAuthnVerifier}; this class owns the
 * challenges, the rows and the trail.
 *
 * <p>Registration challenges live in memory for a few minutes, one per
 * account: a restart simply asks the member to press the button again. The
 * sign-in challenge belongs to the login flow ({@link AuthService}), which
 * only asks here for the options and the verdict.
 */
@Service
public class PasskeyService {

    /** How many keys one account may hold: a phone, a laptop, a hardware key and a spare. */
    static final int MAX_PER_USER = 5;
    static final int CHALLENGE_BYTES = 32;
    /** Milliseconds the browser gives the person to touch the authenticator. */
    static final long CEREMONY_TIMEOUT_MS = 120_000;
    private static final long REGISTRATION_CHALLENGE_SECONDS = 300;
    private static final List<Map<String, Object>> ALGORITHMS = List.of(
            Map.of("type", "public-key", "alg", CoseKey.ES256),
            Map.of("type", "public-key", "alg", CoseKey.RS256));

    private static final Logger log = LoggerFactory.getLogger(PasskeyService.class);

    private record PendingRegistration(byte[] challenge, Instant expiresAt) {
    }

    private final PasskeyCredentialRepository credentials;
    private final WebAuthnVerifier verifier;
    private final SiteConfigService site;
    private final AuditService audit;
    private final AccountSecurityMailer securityMail;
    private final PasswordEncoder passwordEncoder;
    private final SecureRandom random = new SecureRandom();
    private final Map<String, PendingRegistration> pending = new ConcurrentHashMap<>();

    public PasskeyService(PasskeyCredentialRepository credentials, WebAuthnVerifier verifier,
            SiteConfigService site, AuditService audit, AccountSecurityMailer securityMail,
            PasswordEncoder passwordEncoder) {
        this.credentials = credentials;
        this.verifier = verifier;
        this.site = site;
        this.audit = audit;
        this.securityMail = securityMail;
        this.passwordEncoder = passwordEncoder;
    }

    /** Whether a sign-in of this account must present a second factor because of a passkey. */
    @Transactional(readOnly = true)
    public boolean hasAny(ForumUser user) {
        return credentials.countByUser(user) > 0;
    }

    @Transactional(readOnly = true)
    public List<PasskeyDto> list(ForumUser user) {
        return credentials.findByUserOrderByCreatedAtAsc(user).stream().map(PasskeyDto::of).toList();
    }

    /**
     * {@code PublicKeyCredentialCreationOptions} for the browser, as JSON
     * (base64url where the standard wants bytes). The user handle is the
     * numeric id, so a second registration on the same authenticator replaces
     * the first instead of piling up; existing keys are excluded explicitly.
     */
    @Transactional(readOnly = true)
    public Map<String, Object> creationOptions(ForumUser user) {
        if (credentials.countByUser(user) >= MAX_PER_USER) {
            throw new BadRequestException("Ya tienes {0} llaves de acceso; retira una antes de añadir otra.",
                    MAX_PER_USER);
        }
        purgeExpired();
        byte[] challenge = new byte[CHALLENGE_BYTES];
        random.nextBytes(challenge);
        pending.put(user.getUsername(),
                new PendingRegistration(challenge, Instant.now().plusSeconds(REGISTRATION_CHALLENGE_SECONDS)));
        List<Map<String, Object>> exclude = credentials.findByUserOrderByCreatedAtAsc(user).stream()
                .map(credential -> descriptor(credential.getCredentialId(), credential.getTransports())).toList();
        return Map.of(
                "challenge", encode(challenge),
                "rp", Map.of("id", verifier.rpId(), "name", site.current().siteName()),
                "user", Map.of("id", userHandle(user), "name", user.getUsername(), "displayName", user.getUsername()),
                "pubKeyCredParams", ALGORITHMS,
                "timeout", CEREMONY_TIMEOUT_MS,
                "attestation", "none",
                "authenticatorSelection", Map.of("residentKey", "preferred", "userVerification", "preferred"),
                "excludeCredentials", exclude);
    }

    /** Verifies the browser's answer to {@link #creationOptions} and stores the key. */
    @Transactional
    public PasskeyDto register(ForumUser user, PasskeyRegistrationRequest request) {
        purgeExpired();
        PendingRegistration registration = pending.remove(user.getUsername());
        if (registration == null) {
            throw new BadRequestException("El registro de la llave caducó; vuelve a empezar.");
        }
        if (credentials.countByUser(user) >= MAX_PER_USER) {
            throw new BadRequestException("Ya tienes {0} llaves de acceso; retira una antes de añadir otra.",
                    MAX_PER_USER);
        }
        WebAuthnVerifier.Registration verified;
        try {
            verified = verifier.verifyRegistration(decode(request.credential().response().clientDataJSON()),
                    decode(request.credential().response().attestationObject()), registration.challenge());
        } catch (WebAuthnException e) {
            log.warn("Llave de acceso rechazada al registrarla para {}: {}", user.getUsername(), e.getMessage());
            audit.record(user.getUsername(), "passkey_rejected", "Registro de llave de acceso rechazado: "
                    + e.getMessage());
            throw new BadRequestException("La llave de acceso no se pudo verificar. Prueba de nuevo.");
        }
        String credentialId = encode(verified.credentialId());
        if (!credentialId.equals(request.credential().id())
                || credentials.findByCredentialId(credentialId).isPresent()) {
            throw new BadRequestException("Esa llave ya está registrada.");
        }
        PasskeyCredential credential = new PasskeyCredential();
        credential.setUser(user);
        credential.setCredentialId(credentialId);
        credential.setPublicKey(Base64.getEncoder().encodeToString(verified.key().key().getEncoded()));
        credential.setAlgorithm((int) verified.key().algorithm());
        credential.setSignCount(verified.signCount());
        credential.setLabel(request.label().trim());
        credential.setTransports(transports(request.credential().response().transports()));
        credential.setAaguid(verified.aaguid());
        credential.setUserVerified(verified.userVerified());
        credentials.save(credential);
        audit.record(user.getUsername(), "passkey_added", "Llave de acceso «" + credential.getLabel()
                + "» registrada como segundo factor.");
        securityMail.tell(user, AccountSecurityMailer.Event.PASSKEY_ADDED, null);
        return PasskeyDto.of(credential);
    }

    /** Removes one key after checking the password; the trail keeps its label, the table does not. */
    @Transactional
    public void remove(ForumUser user, Long id, String currentPassword) {
        if (!passwordEncoder.matches(currentPassword, user.getPasswordHash())) {
            throw new BadRequestException("La contraseña actual no es correcta.");
        }
        PasskeyCredential credential = credentials.findByIdAndUser(id, user)
                .orElseThrow(() -> new NotFoundException("Llave de acceso", id));
        credentials.delete(credential);
        audit.record(user.getUsername(), "passkey_removed", "Llave de acceso «" + credential.getLabel()
                + "» retirada.");
        securityMail.tell(user, AccountSecurityMailer.Event.PASSKEY_REMOVED, null);
    }

    /** Removes every key of the account (second-factor reset by an administrator); returns how many. */
    @Transactional
    public int removeAll(ForumUser user) {
        List<PasskeyCredential> all = credentials.findByUserOrderByCreatedAtAsc(user);
        credentials.deleteAll(all);
        return all.size();
    }

    /** {@code PublicKeyCredentialRequestOptions} for a sign-in challenge the caller already issued. */
    @Transactional(readOnly = true)
    public Map<String, Object> requestOptions(ForumUser user, byte[] challenge) {
        List<Map<String, Object>> allow = credentials.findByUserOrderByCreatedAtAsc(user).stream()
                .map(credential -> descriptor(credential.getCredentialId(), credential.getTransports())).toList();
        return Map.of(
                "challenge", encode(challenge),
                "rpId", verifier.rpId(),
                "timeout", CEREMONY_TIMEOUT_MS,
                "userVerification", "preferred",
                "allowCredentials", allow);
    }

    public byte[] newChallenge() {
        byte[] challenge = new byte[CHALLENGE_BYTES];
        random.nextBytes(challenge);
        return challenge;
    }

    /**
     * Verdict on an assertion for {@code user}: the key must be one of theirs,
     * the ceremony must answer {@code challenge}, and the counter must move.
     * Empty when refused; the reason goes to the log and the trail.
     */
    @Transactional
    public Optional<PasskeyDto> verifyAssertion(ForumUser user, byte[] challenge,
            PasskeyAssertionRequest.Credential presented) {
        Optional<PasskeyCredential> stored = credentials.findByCredentialId(presented.id())
                .filter(credential -> credential.getUser().getId().equals(user.getId()));
        if (stored.isEmpty()) {
            audit.record(user.getUsername(), "passkey_rejected", "Inicio de sesión con una llave que no es de la "
                    + "cuenta.");
            return Optional.empty();
        }
        PasskeyCredential credential = stored.get();
        try {
            CoseKey key = CoseKey.fromEncoded(Base64.getDecoder().decode(credential.getPublicKey()),
                    credential.getAlgorithm());
            WebAuthnVerifier.Assertion assertion = verifier.verifyAssertion(
                    decode(presented.response().clientDataJSON()), decode(presented.response().authenticatorData()),
                    decode(presented.response().signature()), challenge, key, credential.getSignCount());
            credential.setSignCount(assertion.signCount());
            credential.setLastUsedAt(Instant.now());
            credentials.save(credential);
            return Optional.of(PasskeyDto.of(credential));
        } catch (WebAuthnException e) {
            log.warn("Llave de acceso rechazada al entrar {}: {}", user.getUsername(), e.getMessage());
            audit.record(user.getUsername(), "passkey_rejected", "Llave de acceso «" + credential.getLabel()
                    + "» rechazada al entrar: " + e.getMessage());
            return Optional.empty();
        }
    }

    private void purgeExpired() {
        Instant now = Instant.now();
        pending.entrySet().removeIf(entry -> entry.getValue().expiresAt().isBefore(now));
    }

    private static Map<String, Object> descriptor(String credentialId, String transports) {
        if (transports == null || transports.isBlank()) {
            return Map.of("type", "public-key", "id", credentialId);
        }
        return Map.of("type", "public-key", "id", credentialId, "transports", List.of(transports.split(",")));
    }

    private static String transports(List<String> transports) {
        if (transports == null || transports.isEmpty()) {
            return null;
        }
        String joined = String.join(",", transports.stream()
                .filter(t -> t != null && t.matches("[a-z-]{1,20}")).limit(6).toList());
        return joined.isEmpty() ? null : joined;
    }

    private static String userHandle(ForumUser user) {
        return encode(ByteBuffer.allocate(Long.BYTES).putLong(user.getId()).array());
    }

    static String encode(byte[] bytes) {
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    private static byte[] decode(String base64url) {
        try {
            return Base64.getUrlDecoder().decode(base64url);
        } catch (IllegalArgumentException e) {
            throw new WebAuthnException("campo que no es base64url");
        }
    }
}
