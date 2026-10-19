package com.serenity.forum.user;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.auth.AccountSecurityMailer;
import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.NotFoundException;
import com.serenity.forum.security.TotpService;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Self-service account deletion with a reflection period (ADR 0018).
 *
 * <p>Asking to leave is a decision people sometimes take on their worst
 * night. The request therefore does not close anything: the account keeps
 * working for {@link #REFLECTION} days, Settings shows the date and a way to
 * cancel, and only then the nightly task applies the same erasure the
 * administration would. Proving the password (and the second factor when
 * enabled) is what turns a stolen session into a non-event here.</p>
 */
@Service
public class AccountDeletionService {

    /** Days between the request and the erasure. */
    public static final Duration REFLECTION = Duration.ofDays(14);

    private static final Logger LOG = LoggerFactory.getLogger(AccountDeletionService.class);

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final TotpService totp;
    private final AccountErasureService erasure;
    private final UserMapper mapper;
    private final AuditService audit;
    private final AccountSecurityMailer securityMail;
    private final Clock clock;

    @Autowired
    public AccountDeletionService(UserRepository users, PasswordEncoder passwordEncoder, TotpService totp,
            AccountErasureService erasure, UserMapper mapper, AuditService audit,
            AccountSecurityMailer securityMail) {
        this(users, passwordEncoder, totp, erasure, mapper, audit, securityMail, Clock.systemUTC());
    }

    @SuppressWarnings("checkstyle:ParameterNumber")
    AccountDeletionService(UserRepository users, PasswordEncoder passwordEncoder, TotpService totp,
            AccountErasureService erasure, UserMapper mapper, AuditService audit,
            AccountSecurityMailer securityMail, Clock clock) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.totp = totp;
        this.erasure = erasure;
        this.mapper = mapper;
        this.audit = audit;
        this.securityMail = securityMail;
        this.clock = clock;
    }

    /** The day the account will be erased, or null when nothing is pending. */
    public static Instant scheduledFor(ForumUser user) {
        Instant requested = user.getDeletionRequestedAt();
        return requested == null ? null : requested.plus(REFLECTION);
    }

    /**
     * Opens (or re-dates) the request after proving the password and, when
     * the account uses it, the second factor. Staff accounts cannot leave
     * by themselves: another administrator has to take them off the team
     * first, so that a board never loses its last administrator by accident.
     */
    @Transactional
    public SelfDto request(String username, AccountDeletionRequest request) {
        ForumUser user = requireUser(username);
        if (user.isStaff()) {
            throw new ForbiddenException("Las cuentas del equipo no pueden darse de baja por sí mismas: "
                    + "pide a otra persona administradora que te retire del equipo primero.");
        }
        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            throw new BadRequestException("La contraseña no es correcta.");
        }
        if (user.isTotpEnabled()) {
            if (request.totp() == null || request.totp().isBlank()) {
                throw new BadRequestException("Esta cuenta usa segundo factor: añade el código de tu aplicación.");
            }
            if (!totp.verifyOnce(user.getUsername(), user.getTotpSecret(), request.totp())) {
                throw new BadRequestException("El código de segundo factor no es correcto.");
            }
        }
        // Whole seconds: the date is shown to people and compared by clients.
        user.setDeletionRequestedAt(clock.instant().truncatedTo(ChronoUnit.SECONDS));
        users.save(user);
        audit.record(username, "account_deletion_requested",
                "Baja pedida por la propia persona; se aplicará el " + scheduledFor(user));
        securityMail.tell(user, AccountSecurityMailer.Event.DELETION_REQUESTED, scheduledFor(user));
        return mapper.toSelf(user);
    }

    /** Closes the request; nothing was touched, so there is nothing to restore. */
    @Transactional
    public SelfDto cancel(String username) {
        ForumUser user = requireUser(username);
        if (user.getDeletionRequestedAt() == null) {
            throw new BadRequestException("No hay ninguna baja pendiente.");
        }
        user.setDeletionRequestedAt(null);
        users.save(user);
        audit.record(username, "account_deletion_cancelled", "Baja cancelada por la propia persona");
        return mapper.toSelf(user);
    }

    /**
     * Applies the erasure to every request whose reflection period is over.
     * Runs nightly; one failure does not stop the rest.
     */
    @Scheduled(cron = "0 45 4 * * *")
    public void executeDue() {
        executeDueAt(clock.instant());
    }

    /** Same as {@link #executeDue()} for a given instant; returns how many accounts left. */
    public int executeDueAt(Instant now) {
        List<ForumUser> due = users.findDueForDeletion(now.minus(REFLECTION));
        int erased = 0;
        for (ForumUser user : due) {
            try {
                erasure.erase(user, user.getUsername(),
                        "Baja pedida por la propia persona; plazo de reflexión cumplido");
                erased++;
            } catch (RuntimeException ex) {
                LOG.error("No se pudo aplicar la baja de la cuenta {}", user.getId(), ex);
            }
        }
        if (erased > 0) {
            LOG.info("account deletions applied: {}", erased);
        }
        return erased;
    }

    private ForumUser requireUser(String username) {
        return users.findByUsername(username).orElseThrow(() -> new NotFoundException("Usuario", username));
    }
}
