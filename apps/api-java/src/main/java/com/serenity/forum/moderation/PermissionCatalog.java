package com.serenity.forum.moderation;

import com.serenity.forum.common.i18n.MessageKey;
import com.serenity.forum.user.Role;
import com.serenity.forum.user.UserPermissionInfoDto;

import java.util.List;
import java.util.Set;

/**
 * Catalogue of granular permissions. Administrators always hold every
 * permission; staff hold the {@code moderation.*} set by default; members
 * hold none until an administrator grants them.
 */
public final class PermissionCatalog {

    /** Review the report queue and close or dismiss complaints. */
    public static final String REPORTS = "moderation.reports";

    /** Issue and lift bans, and manage appeals. */
    public static final String BANS = "moderation.bans";

    /** Isolate members from interacting with specific profiles. */
    public static final String ISOLATION = "moderation.isolation";

    /**
     * Act on content of others: edit and withdraw messages, change tags and
     * prefixes, close, move and pin threads, mark solutions, flag spam (B-74;
     * before 2.141.0 only the console doors hung from the key and the actions
     * themselves went by role).
     */
    public static final String POSTS = "moderation.posts";

    /** Read the staff audit trail and member moderation history. */
    public static final String AUDIT = "moderation.audit";

    /**
     * Read and review the wellbeing signals (S-34). Apart from the report
     * queue on purpose: a signal says that somebody may be in difficulty,
     * which is the most delicate thing the forum knows about a member, so
     * delegating the complaints does not hand it over.
     */
    public static final String SAFETY = "moderation.safety";

    /** Issue formal warnings to members. */
    public static final String WARNINGS = "moderation.warnings";

    /**
     * Delegate granular permissions to other members. Holding it is holding
     * the whole catalogue —whoever can grant can grant themselves— which is
     * why it must not double as a generic "admin" key (S-39).
     */
    public static final String ADMIN_PERMISSIONS = "admin.permissions";

    /** Site settings, invitation codes, the search index and the mail digest run (S-39). */
    public static final String SITE = "admin.site";

    /** Read and export the security trail ({@code audit_log}), apart from the moderation log (S-39). */
    public static final String SECURITY_AUDIT = "admin.audit";

    /** Configure the automoderation ruleset (word filters). */
    public static final String AUTOMOD = "admin.automod";

    private PermissionCatalog() {
        // Catalogue of constants.
    }

    /**
     * Every catalogue entry with its human label and default holders.
     */
    public static List<UserPermissionInfoDto> entries() {
        return List.of(
                entry(REPORTS, MessageKey.of("Revisar la cola de denuncias"), Set.of(Role.STAFF)),
                entry(SAFETY, MessageKey.of("Revisar las señales de apoyo"), Set.of(Role.STAFF)),
                entry(BANS, MessageKey.of("Gestionar sanciones y apelaciones"), Set.of(Role.STAFF)),
                entry(ISOLATION, MessageKey.of("Aislar interacciones entre perfiles"), Set.of(Role.STAFF)),
                entry(POSTS,
                        MessageKey.of("Moderar mensajes e hilos ajenos (editar, retirar, fijar, cerrar, mover, spam)"),
                        Set.of(Role.STAFF)),
                entry(AUDIT, MessageKey.of("Consultar la auditoría del equipo"), Set.of(Role.STAFF)),
                entry(WARNINGS, MessageKey.of("Emitir avisos formales a miembros"), Set.of(Role.STAFF)),
                entry(AUTOMOD, MessageKey.of("Configurar la automoderación"), Set.of()),
                entry(SITE, MessageKey.of("Configurar el sitio, invitaciones, índice y resumen"), Set.of()),
                entry(SECURITY_AUDIT, MessageKey.of("Consultar el registro de seguridad"), Set.of()),
                entry(ADMIN_PERMISSIONS, MessageKey.of("Delegar permisos a otros miembros"), Set.of()));
    }

    /** The label is a dictionary key: the console translates it when it lists the catalogue. */
    private static UserPermissionInfoDto entry(String key, MessageKey label, Set<Role> defaults) {
        return new UserPermissionInfoDto(key, label.text(), defaults);
    }

    /**
     * True when the key exists in the catalogue.
     */
    public static boolean exists(String key) {
        return entries().stream().anyMatch(entry -> entry.key().equals(key));
    }
}
