package com.serenity.forum.moderation;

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

    /** Pin posts and flag content as spam. */
    public static final String POSTS = "moderation.posts";

    /** Read the staff audit trail and member moderation history. */
    public static final String AUDIT = "moderation.audit";

    /** Issue formal warnings to members. */
    public static final String WARNINGS = "moderation.warnings";

    /** Assign roles and granular permissions to other members. */
    public static final String ADMIN_PERMISSIONS = "admin.permissions";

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
                new UserPermissionInfoDto(REPORTS, "Revisar la cola de denuncias", Set.of(Role.STAFF)),
                new UserPermissionInfoDto(BANS, "Gestionar sanciones y apelaciones", Set.of(Role.STAFF)),
                new UserPermissionInfoDto(ISOLATION, "Aislar interacciones entre perfiles", Set.of(Role.STAFF)),
                new UserPermissionInfoDto(POSTS, "Fijar mensajes y marcar spam", Set.of(Role.STAFF)),
                new UserPermissionInfoDto(AUDIT, "Consultar la auditoría del equipo", Set.of(Role.STAFF)),
                new UserPermissionInfoDto(WARNINGS, "Emitir avisos formales a miembros", Set.of(Role.STAFF)),
                new UserPermissionInfoDto(AUTOMOD, "Configurar la automoderación", Set.of()),
                new UserPermissionInfoDto(ADMIN_PERMISSIONS, "Asignar roles y permisos", Set.of()));
    }

    /**
     * True when the key exists in the catalogue.
     */
    public static boolean exists(String key) {
        return entries().stream().anyMatch(entry -> entry.key().equals(key));
    }
}
