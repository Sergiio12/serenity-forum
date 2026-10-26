package com.serenity.forum.access;

import com.serenity.forum.common.Pagination;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.moderation.PermissionCatalog;
import com.serenity.forum.moderation.PermissionService;
import com.serenity.forum.security.StepUp;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import org.springframework.data.domain.Page;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/**
 * Administration entry points of the access control: invite codes for the
 * private board and the security audit trail.
 */
@RestController
@RequestMapping("/api/admin")
public class AccessAdminController {

    /**
     * Payload for minting an invite code.
     */
    public record CreateInviteRequest(
            @Size(max = 200, message = "la nota no puede superar los 200 caracteres") String note,
            @Min(value = 0, message = "los días de validez no pueden ser negativos")
            @Max(value = 365, message = "los días de validez no pueden superar un año") int validDays) {
    }

    private static final int MAX_FILTER_LENGTH = 60;

    private final InviteService invites;
    private final AuditEntryRepository auditEntries;
    private final AuditExportService auditExport;
    private final PermissionService permissions;

    public AccessAdminController(InviteService invites, AuditEntryRepository auditEntries,
            AuditExportService auditExport, PermissionService permissions) {
        this.invites = invites;
        this.auditEntries = auditEntries;
        this.auditExport = auditExport;
        this.permissions = permissions;
    }

    /**
     * Mints a single-use registration code. Administrators only, with a
     * recent proof of credentials: on a private board a code is a door, and
     * opening one weighs as much as switching the access mode (S-103).
     */
    @PostMapping("/invites")
    @ResponseStatus(HttpStatus.CREATED)
    @StepUp
    public InviteDto create(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody CreateInviteRequest request) {
        permissions.require(principal.getUsername(), PermissionCatalog.SITE);
        return invites.create(principal.getUsername(), request.note(), request.validDays());
    }

    /**
     * Lists every invite code, newest first. Administrators only.
     */
    @GetMapping("/invites")
    public List<InviteDto> list(@AuthenticationPrincipal UserDetails principal) {
        permissions.require(principal.getUsername(), PermissionCatalog.SITE);
        return invites.listAll();
    }

    /**
     * Withdraws an unused code. Administrators only.
     */
    @DeleteMapping("/invites/{code}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void revoke(@AuthenticationPrincipal UserDetails principal, @PathVariable String code) {
        permissions.require(principal.getUsername(), PermissionCatalog.SITE);
        invites.revoke(principal.getUsername(), code);
    }

    /**
     * The security trail, newest first. Administrators only. {@code actor} and
     * {@code action} narrow it (exact match, blank means no filter), so the
     * console can answer "what did this account do" or "every rejected login"
     * without paging through everything.
     */
    @GetMapping("/audit")
    public PageResponse<AuditDto> audit(@AuthenticationPrincipal UserDetails principal,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "25") int size,
            @RequestParam(required = false) String actor,
            @RequestParam(required = false) String action) {
        permissions.require(principal.getUsername(), PermissionCatalog.SECURITY_AUDIT);
        Page<AuditDto> entries = auditEntries
                .page(blankToNull(actor), blankToNull(action), Pagination.limited(page, size))
                .map(entry -> new AuditDto(entry.getId(), entry.getActor(), entry.getAction(),
                        entry.getDetail(), entry.getCreatedAt()));
        return new PageResponse<>(entries.getContent(), entries.getNumber(), entries.getSize(),
                entries.getTotalElements(), entries.getTotalPages());
    }

    /** Exact-match filters: blank means none; anything longer than a code or a username matches nothing. */
    private static String blankToNull(String value) {
        if (value == null || value.isBlank()) {
            return null;
        }
        String clean = value.trim();
        return clean.length() > MAX_FILTER_LENGTH ? clean.substring(0, MAX_FILTER_LENGTH) : clean;
    }

    /**
     * The action codes present in the trail, busiest first. Administrators
     * only. Feeds the filters of the offline audit console.
     */
    @GetMapping("/audit/actions")
    public List<AuditActionDto> auditActions(@AuthenticationPrincipal UserDetails principal) {
        permissions.require(principal.getUsername(), PermissionCatalog.SECURITY_AUDIT);
        return auditExport.actions();
    }

    /**
     * Downloads the filtered trail as NDJSON (one JSON object per line, same
     * field names as {@link AuditDto}) so external audit tooling can work
     * offline. Administrators only.
     *
     * @param actor  exact username, or absent for every actor
     * @param action exact action code, or absent for every action
     * @param since  inclusive ISO-8601 lower bound (ej. {@code 2026-09-01T00:00:00Z})
     * @param until  inclusive ISO-8601 upper bound
     * @param limit  rows to return; clamped to {@link AuditExportService#MAX_LIMIT}
     */
    @GetMapping(value = "/audit/export", produces = "application/x-ndjson;charset=UTF-8")
    @StepUp
    public ResponseEntity<String> exportAudit(@AuthenticationPrincipal UserDetails principal,
            @RequestParam(required = false) String actor,
            @RequestParam(required = false) String action,
            @RequestParam(required = false) String since,
            @RequestParam(required = false) String until,
            @RequestParam(defaultValue = "1000") int limit) {
        permissions.require(principal.getUsername(), PermissionCatalog.SECURITY_AUDIT);
        List<AuditEntry> rows = auditExport.query(actor, action,
                AuditExportService.parseInstant(since, "since"),
                AuditExportService.parseInstant(until, "until"), limit);
        String filename = "serenity-audit-" + LocalDate.now() + ".ndjson";
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + filename + "\"")
                .body(auditExport.toNdjson(rows));
    }
}
