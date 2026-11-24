package com.serenity.forum.access;

import com.serenity.forum.common.BadRequestException;
import com.serenity.forum.common.ConflictException;
import com.serenity.forum.common.RowLocks;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;

/**
 * Lifecycle of the registration codes: the administration mints them, hands
 * them to authorized people, and the codes are burned on first use. Codes use
 * an unambiguous alphabet (no 0/O, 1/I/L) so they survive being read aloud or
 * copied by hand.
 */
@Service
public class InviteService {

    /** Alphanumeric code alphabet: 32 chars, no easily confused glyphs. */
    private static final char[] ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789".toCharArray();
    private static final int GROUPS = 3;
    private static final int GROUP_LENGTH = 4;

    private final InviteCodeRepository invites;
    private final AuditService audit;
    private final RowLocks rowLocks;

    public InviteService(InviteCodeRepository invites, AuditService audit, RowLocks rowLocks) {
        this.invites = invites;
        this.audit = audit;
        this.rowLocks = rowLocks;
    }

    /**
     * Mints a code for the private board and records who created it.
     */
    @Transactional
    public InviteDto create(String actorUsername, String note, int validDays) {
        Instant expiresAt = validDays > 0 ? Instant.now().plus(Duration.ofDays(validDays)) : null;
        InviteCode invite = new InviteCode(nextCode(), trimNote(note), actorUsername, expiresAt);
        invites.save(invite);
        audit.record(actorUsername, "invite_created", "Invitación " + invite.getCode());
        return toDto(invite);
    }

    /**
     * Every code ever minted, newest first, for the administration list.
     */
    @Transactional(readOnly = true)
    public List<InviteDto> listAll() {
        return invites.findAll().stream()
                .sorted((a, b) -> b.getCreatedAt().compareTo(a.getCreatedAt()))
                .map(InviteService::toDto)
                .toList();
    }

    /**
     * Withdraws an unused code so it can no longer be redeemed.
     */
    @Transactional
    public void revoke(String actorUsername, String rawCode) {
        InviteCode invite = invites.findByCodeIgnoreCase(normalize(rawCode))
                .orElseThrow(() -> new BadRequestException("Ese código de invitación no existe."));
        if (invite.getUsedBy() != null) {
            throw new BadRequestException("Ese código ya fue utilizado y no se puede revocar.");
        }
        invite.setRevoked(true);
        invites.save(invite);
        audit.record(actorUsername, "invite_revoked", "Invitación " + invite.getCode() + " retirada");
    }

    /**
     * Validates a code without burning it, so an invalid registration never
     * wastes an invitation.
     */
    @Transactional(readOnly = true)
    public InviteCode requireUsable(String rawCode) {
        if (rawCode == null || rawCode.isBlank()) {
            throw new BadRequestException(
                    "Este foro es privado: necesitas un código de invitación para crear la cuenta.");
        }
        InviteCode invite = invites.findByCodeIgnoreCase(normalize(rawCode))
                .orElseThrow(() -> new BadRequestException("El código de invitación no es válido."));
        if (!invite.isUsable()) {
            throw new BadRequestException("El código de invitación ya no se puede usar (usado, retirado o caducado).");
        }
        return invite;
    }

    /**
     * Burns a validated code in the name of the account that just registered.
     * The row is re-read under lock and judged again: {@link #requireUsable}
     * decided on a snapshot, and two sign-ups racing on the same code would
     * otherwise both get through a single-use door (S-101). The loser's
     * registration rolls back with the exception.
     */
    @Transactional
    public void consume(InviteCode invite, String username) {
        InviteCode locked = invites.findById(invite.getId())
                .orElseThrow(() -> new ConflictException("El código de invitación acaba de dejar de ser válido."));
        rowLocks.lock(locked);
        if (!locked.isUsable()) {
            throw new ConflictException("El código de invitación acaba de usarse en otro registro.");
        }
        locked.markUsed(username);
        invites.save(locked);
        audit.record(username, "invite_used", "Registro con la invitación " + locked.getCode());
    }

    private String nextCode() {
        SecureRandom random = new SecureRandom();
        StringBuilder builder = new StringBuilder();
        for (int group = 0; group < GROUPS; group++) {
            if (group > 0) {
                builder.append('-');
            }
            for (int i = 0; i < GROUP_LENGTH; i++) {
                builder.append(ALPHABET[random.nextInt(ALPHABET.length)]);
            }
        }
        return builder.toString();
    }

    private static String normalize(String rawCode) {
        return rawCode == null ? "" : rawCode.trim().toUpperCase(Locale.ROOT);
    }

    private static String trimNote(String note) {
        if (note == null) {
            return null;
        }
        String trimmed = note.trim();
        return trimmed.isEmpty() ? null : (trimmed.length() > 200 ? trimmed.substring(0, 200) : trimmed);
    }

    private static InviteDto toDto(InviteCode invite) {
        return new InviteDto(invite.getId(), invite.getCode(), invite.getNote(), invite.getCreatedByName(),
                invite.getCreatedAt(), invite.getExpiresAt(), invite.getUsedBy(), invite.getUsedAt(),
                invite.isRevoked());
    }
}
