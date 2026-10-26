package com.serenity.forum.siteconfig;

import com.serenity.forum.access.AuditService;
import com.serenity.forum.moderation.PermissionCatalog;
import com.serenity.forum.moderation.PermissionService;
import com.serenity.forum.security.StepUp;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Public configuration of the board and the administrator entry point that
 * changes it.
 */
@RestController
@RequestMapping("/api")
public class SiteConfigController {

    private final SiteConfigService siteConfig;
    private final PermissionService permissions;
    private final AuditService audit;

    public SiteConfigController(SiteConfigService siteConfig, PermissionService permissions, AuditService audit) {
        this.siteConfig = siteConfig;
        this.permissions = permissions;
        this.audit = audit;
    }

    /**
     * The board configuration as the whole community sees it.
     */
    @GetMapping("/site")
    public SiteConfigDto site() {
        return siteConfig.current();
    }

    /**
     * Updates the board configuration. Administrators only.
     */
    @PutMapping("/admin/site")
    @ResponseStatus(HttpStatus.OK)
    @StepUp
    public SiteConfigDto update(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody UpdateSiteConfigRequest request) {
        String previousMode = siteConfig.accessMode();
        permissions.require(principal.getUsername(), PermissionCatalog.SITE);
        siteConfig.update(request);
        String previous = previousMode;
        String detail = "acceso=" + request.accessMode() + ", registro="
                + (request.registrationOpen() ? "abierto" : "cerrado");
        if (!request.accessMode().equals(previous)) {
            audit.record(principal.getUsername(), "access_mode_changed",
                    "Modo de acceso " + previous + " -> " + request.accessMode() + " (" + detail + ")");
        } else {
            audit.record(principal.getUsername(), "config_changed", detail);
        }
        return siteConfig.current();
    }
}
