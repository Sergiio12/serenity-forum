package com.serenity.forum.search;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.moderation.PermissionCatalog;
import com.serenity.forum.moderation.PermissionService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * The operator's lever over the search index (ADR 0025): a full rebuild,
 * for after a restore from backup or when something looks off. The index
 * follows every write on its own; this is the safety net, not the routine.
 */
@RestController
@RequestMapping("/api/admin/search")
public class SearchAdminController {

    private final SearchIndexRebuilder rebuilder;
    private final PermissionService permissions;
    private final AuditService audit;

    public SearchAdminController(SearchIndexRebuilder rebuilder, PermissionService permissions,
            AuditService audit) {
        this.rebuilder = rebuilder;
        this.permissions = permissions;
        this.audit = audit;
    }

    /** Rebuilds the whole index now. Administrators only; 409 while another rebuild runs. */
    @PostMapping("/reindex")
    public SearchReindexReportDto reindex(@AuthenticationPrincipal UserDetails principal) {
        permissions.require(principal.getUsername(), PermissionCatalog.ADMIN_PERMISSIONS);
        SearchReindexReportDto report = rebuilder.rebuild();
        audit.record(principal.getUsername(), "search_reindexed", "Índice de búsqueda reconstruido: "
                + report.threads() + " hilos y " + report.posts() + " mensajes.");
        return report;
    }
}
