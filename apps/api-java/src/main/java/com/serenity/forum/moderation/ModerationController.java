package com.serenity.forum.moderation;

import com.serenity.forum.common.PageResponse;
import com.serenity.forum.post.PostModerationService;
import com.serenity.forum.post.PinResultDto;
import com.serenity.forum.security.StepUp;
import com.serenity.forum.user.SelfDto;
import com.serenity.forum.user.UserPermissionsDto;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Moderation command center: report queue, timed bans, appeals, profile
 * isolation, granular permissions and the audit trail. Permission checks live
 * in the services so every entry point stays audited.
 */
@RestController
@RequestMapping("/api")
public class ModerationController {

    private final ModerationService moderationService;
    private final UserAdminService userAdminService;
    private final PermissionService permissionService;
    private final PostModerationService postModerationService;
    private final MemberContextService memberContextService;
    private final StaffTools staff;
    private final com.serenity.forum.security.PostingRateGuard flood;

    public ModerationController(ModerationService moderationService, UserAdminService userAdminService,
            PermissionService permissionService, PostModerationService postModerationService,
            MemberContextService memberContextService, StaffTools staff,
            com.serenity.forum.security.PostingRateGuard flood) {
        this.moderationService = moderationService;
        this.userAdminService = userAdminService;
        this.permissionService = permissionService;
        this.postModerationService = postModerationService;
        this.memberContextService = memberContextService;
        this.staff = staff;
        this.flood = flood;
    }

    /**
     * Anti-spam quarantine queue: first messages of fresh accounts.
     */
    @GetMapping("/moderation/quarantine")
    public List<com.serenity.forum.moderation.QuarantinedPostDto> quarantine(
            @AuthenticationPrincipal UserDetails principal) {
        permissionService.require(principal.getUsername(), PermissionCatalog.REPORTS);
        return postModerationService.quarantineQueue();
    }

    /** Approves a quarantined message so the community can see it. */
    @PostMapping("/moderation/quarantine/{postId}/approve")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void approveQuarantined(@PathVariable long postId, @AuthenticationPrincipal UserDetails principal) {
        permissionService.require(principal.getUsername(), PermissionCatalog.REPORTS);
        postModerationService.approveQuarantined(postId, principal.getUsername());
    }

    /** Rejects a quarantined message: removed and the author notified. */
    @PostMapping("/moderation/quarantine/{postId}/reject")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void rejectQuarantined(@PathVariable long postId, @AuthenticationPrincipal UserDetails principal) {
        permissionService.require(principal.getUsername(), PermissionCatalog.REPORTS);
        postModerationService.rejectQuarantined(postId, principal.getUsername());
    }

    /**
     * Files a complaint about a message.
     */
    @PostMapping("/reports")
    @ResponseStatus(HttpStatus.CREATED)
    public ReportDto createReport(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody CreateReportRequest request) {
        flood.checkReport(principal.getUsername());
        return moderationService.create(principal.getUsername(), request);
    }

    /**
     * Lists the moderation queue (optionally by status). Requires the reports permission.
     */
    @GetMapping("/reports")
    public PageResponse<ReportDto> listReports(@AuthenticationPrincipal UserDetails principal,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "15") int size) {
        permissionService.require(principal.getUsername(), PermissionCatalog.REPORTS);
        return moderationService.list(status, page, size);
    }

    /**
     * Resolves a report: the reported content broke the rules.
     */
    @PostMapping("/reports/{id}/resolve")
    public ReportDto resolveReport(@PathVariable long id, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody ResolutionRequest request) {
        permissionService.require(principal.getUsername(), PermissionCatalog.REPORTS);
        return moderationService.resolve(id, principal.getUsername(), request.note());
    }

    /**
     * Dismisses a report: the reviewed content was fine.
     */
    @PostMapping("/reports/{id}/dismiss")
    public ReportDto dismissReport(@PathVariable long id, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody ResolutionRequest request) {
        permissionService.require(principal.getUsername(), PermissionCatalog.REPORTS);
        return moderationService.dismiss(id, principal.getUsername(), request.note());
    }

    /**
     * Closes several queued reports with a single verdict. Reports already
     * reviewed or gone are skipped, never an error. Requires the reports
     * permission.
     */
    @PostMapping("/reports/bulk")
    public BulkReportResultDto bulkResolveReports(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody BulkReportRequest request) {
        permissionService.require(principal.getUsername(), PermissionCatalog.REPORTS);
        return moderationService.bulkClose(request, principal.getUsername());
    }

    /**
     * Issues a formal warning with escalation points. Requires the warnings permission.
     */
    @PostMapping("/moderation/users/{username}/warn")
    public WarningDto warn(@PathVariable String username, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody WarnRequest request) {
        permissionService.require(principal.getUsername(), PermissionCatalog.WARNINGS);
        return staff.warnings().warn(username, principal.getUsername(), request);
    }

    /**
     * Lists the warnings of one member. Requires the warnings permission.
     */
    @GetMapping("/moderation/users/{username}/warnings")
    public List<WarningDto> warningsOf(@PathVariable String username,
            @AuthenticationPrincipal UserDetails principal) {
        permissionService.require(principal.getUsername(), PermissionCatalog.WARNINGS);
        return staff.warnings().listFor(username);
    }

    /**
     * Lists every recent warning, for the console tab. Requires the warnings permission.
     */
    @GetMapping("/moderation/warnings")
    public List<WarningDto> allWarnings(@AuthenticationPrincipal UserDetails principal) {
        permissionService.require(principal.getUsername(), PermissionCatalog.WARNINGS);
        return staff.warnings().listAll();
    }

    /**
     * Lists the moderation history of one member. Requires the audit permission.
     */
    @GetMapping("/moderation/users/{username}/history")
    public List<LogEntryDto> memberHistory(@PathVariable String username,
            @AuthenticationPrincipal UserDetails principal) {
        permissionService.require(principal.getUsername(), PermissionCatalog.AUDIT);
        return userAdminService.history(username);
    }

    /**
     * Returns the staff audit trail with optional filters by action and by
     * moderator. Requires the audit permission.
     */
    @GetMapping("/moderation/log")
    public PageResponse<LogEntryDto> log(@AuthenticationPrincipal UserDetails principal,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "15") int size,
            @RequestParam(required = false) String action, @RequestParam(required = false) String moderator) {
        permissionService.require(principal.getUsername(), PermissionCatalog.AUDIT);
        return moderationService.listLog(page, size, action, moderator);
    }

    /**
     * Staff dossier of one member: warnings, notes, sanctions and how often
     * their content has been reported. Requires the audit permission.
     */
    @GetMapping("/moderation/users/{username}/context")
    public MemberContextDto memberContext(@PathVariable String username,
            @AuthenticationPrincipal UserDetails principal) {
        permissionService.require(principal.getUsername(), PermissionCatalog.AUDIT);
        return memberContextService.of(username);
    }

    /**
     * Private staff notes about a member. Requires the warnings permission.
     */
    @GetMapping("/moderation/users/{username}/notes")
    public List<MemberNoteDto> memberNotes(@PathVariable String username,
            @AuthenticationPrincipal UserDetails principal) {
        permissionService.require(principal.getUsername(), PermissionCatalog.WARNINGS);
        return moderationService.memberNotes(username);
    }

    /**
     * Adds a private staff note about a member and audits it.
     */
    @PostMapping("/moderation/users/{username}/notes")
    public MemberNoteDto addMemberNote(@PathVariable String username,
            @AuthenticationPrincipal UserDetails principal, @Valid @RequestBody MemberNoteRequest request) {
        permissionService.require(principal.getUsername(), PermissionCatalog.WARNINGS);
        return moderationService.addMemberNote(principal.getUsername(), username, request.note());
    }

    /**
     * Removes a staff note: only its author or an administrator.
     */
    @DeleteMapping("/moderation/notes/{id}")
    public void removeMemberNote(@PathVariable long id, @AuthenticationPrincipal UserDetails principal) {
        permissionService.require(principal.getUsername(), PermissionCatalog.WARNINGS);
        moderationService.removeMemberNote(principal.getUsername(), id);
    }

    /**
     * Number of items awaiting a verdict, for the badge of the staff
     * navigation. Same permission as the dashboard.
     */
    @GetMapping("/moderation/pending-count")
    public PendingCountDto pendingCount(@AuthenticationPrincipal UserDetails principal) {
        permissionService.require(principal.getUsername(), PermissionCatalog.AUDIT);
        return moderationService.pendingCount();
    }

    /**
     * Returns the moderation dashboard counters. Staff only.
     */
    @GetMapping("/moderation/overview")
    public ModerationOverviewDto overview(@AuthenticationPrincipal UserDetails principal) {
        permissionService.require(principal.getUsername(), PermissionCatalog.AUDIT);
        return moderationService.overview();
    }

    /**
     * Suspends a member for the chosen duration (null seconds = permanent).
     */
    @PostMapping("/moderation/users/{username}/ban")
    public BanDto ban(@PathVariable String username, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody BanRequest request) {
        permissionService.require(principal.getUsername(), PermissionCatalog.BANS);
        return staff.bans().ban(username, principal.getUsername(), request.reason(), request.durationSeconds());
    }

    /**
     * Lifts the active suspension of a member.
     */
    @PostMapping("/moderation/users/{username}/unban")
    public BanDto unban(@PathVariable String username, @AuthenticationPrincipal UserDetails principal) {
        permissionService.require(principal.getUsername(), PermissionCatalog.BANS);
        return staff.bans().liftActive(username, principal.getUsername(), null);
    }

    /**
     * Lists the ban book: {@code active} bans or the full history.
     */
    @GetMapping("/moderation/bans")
    public PageResponse<BanDto> bans(@AuthenticationPrincipal UserDetails principal,
            @RequestParam(defaultValue = "active") String filter,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "15") int size) {
        permissionService.require(principal.getUsername(), PermissionCatalog.BANS);
        return staff.bans().list(filter, page, size);
    }

    /**
     * Lifts one specific ban from the history book.
     */
    @PostMapping("/moderation/bans/{id}/lift")
    public BanDto liftBan(@PathVariable long id, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody LiftBanRequest request) {
        permissionService.require(principal.getUsername(), PermissionCatalog.BANS);
        return staff.bans().lift(id, principal.getUsername(), request.note());
    }

    /**
     * The sanction screen of the logged member: active ban, remaining time,
     * appeal state and isolated profiles.
     */
    @GetMapping("/me/sanction")
    public SanctionViewDto mySanction(@AuthenticationPrincipal UserDetails principal) {
        return staff.bans().sanctionViewFor(principal.getUsername());
    }

    /**
     * Files the logged member's appeal against their active ban.
     */
    @PostMapping("/appeals")
    @ResponseStatus(HttpStatus.CREATED)
    public AppealDto createAppeal(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody AppealRequest request) {
        return staff.appeals().create(principal.getUsername(), request.message(), request.banId());
    }

    /**
     * Lists appeals for the staff console. Requires the bans permission.
     */
    @GetMapping("/moderation/appeals")
    public PageResponse<AppealDto> appeals(@AuthenticationPrincipal UserDetails principal,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "15") int size) {
        permissionService.require(principal.getUsername(), PermissionCatalog.BANS);
        return staff.appeals().list(status, page, size);
    }

    /**
     * Assigns an appeal to a staff member (defaults to the acting moderator).
     */
    @PostMapping("/moderation/appeals/{id}/assign")
    public AppealDto assignAppeal(@PathVariable long id, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody AppealAssignRequest request) {
        permissionService.require(principal.getUsername(), PermissionCatalog.BANS);
        return staff.appeals().assign(id, principal.getUsername(), request.assignee());
    }

    /**
     * Resolves an appeal; accepting it lifts the underlying ban.
     */
    @PostMapping("/moderation/appeals/{id}/resolve")
    public AppealDto resolveAppeal(@PathVariable long id, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody AppealResolveRequest request) {
        permissionService.require(principal.getUsername(), PermissionCatalog.BANS);
        return staff.appeals().resolve(id, principal.getUsername(), request.accept(), request.note());
    }

    /**
     * Isolates a member from interacting with another profile.
     */
    @PostMapping("/moderation/users/{username}/isolate")
    public IsolationDto isolate(@PathVariable String username, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody IsolationRequest request) {
        permissionService.require(principal.getUsername(), PermissionCatalog.ISOLATION);
        return staff.isolations().isolate(username, principal.getUsername(), request.target(), request.reason());
    }

    /**
     * Removes an isolation pair.
     */
    @DeleteMapping("/moderation/users/{username}/isolate/{target}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void liftIsolation(@PathVariable String username, @PathVariable String target,
            @AuthenticationPrincipal UserDetails principal) {
        permissionService.require(principal.getUsername(), PermissionCatalog.ISOLATION);
        staff.isolations().lift(username, principal.getUsername(), target);
    }

    /**
     * Lists every isolation pair, for the console tab.
     */
    @GetMapping("/moderation/isolations")
    public List<IsolationDto> isolations(@AuthenticationPrincipal UserDetails principal) {
        permissionService.require(principal.getUsername(), PermissionCatalog.ISOLATION);
        return staff.isolations().listAll();
    }

    /**
     * Lists the isolations of one member. Requires the isolation permission.
     */
    @GetMapping("/moderation/users/{username}/isolation")
    public List<IsolationDto> isolation(@PathVariable String username,
            @AuthenticationPrincipal UserDetails principal) {
        permissionService.require(principal.getUsername(), PermissionCatalog.ISOLATION);
        return staff.isolations().listFor(username);
    }

    /**
     * Silences a member for a bounded period. Requires the sanctions permission,
     * like the suspension next to it, and the hierarchy rules apply.
     */
    @PostMapping("/moderation/users/{username}/mute")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void mute(@PathVariable String username, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody MuteRequest request) {
        permissionService.require(principal.getUsername(), PermissionCatalog.BANS);
        userAdminService.mute(username, principal.getUsername(), request.hours(), request.reason());
    }

    /**
     * Lifts a silence. Requires the sanctions permission and the hierarchy rules.
     */
    @PostMapping("/moderation/users/{username}/unmute")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unmute(@PathVariable String username, @AuthenticationPrincipal UserDetails principal) {
        permissionService.require(principal.getUsername(), PermissionCatalog.BANS);
        userAdminService.unmute(username, principal.getUsername());
    }

    /**
     * Changes the role of a member. Administrator only.
     */
    @PutMapping("/moderation/users/{username}/role")
    @StepUp
    public SelfDto changeRole(@PathVariable String username, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody RoleRequest request) {
        return userAdminService.changeRole(username, principal.getUsername(), request.role());
    }

    /**
     * Deletes a member account. Administrator only; the account is
     * tombstoned, never physically removed.
     */
    @DeleteMapping("/admin/users/{username}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @StepUp
    public void deleteAccount(@PathVariable String username, @AuthenticationPrincipal UserDetails principal) {
        userAdminService.deleteAccount(username, principal.getUsername());
    }

    /**
     * Permission catalogue for the admin console.
     */
    @GetMapping("/admin/permissions")
    public List<com.serenity.forum.user.UserPermissionInfoDto> permissionCatalog(
            @AuthenticationPrincipal UserDetails principal) {
        permissionService.require(principal.getUsername(), PermissionCatalog.ADMIN_PERMISSIONS);
        return permissionService.catalogue();
    }

    /**
     * Effective permissions and stored overrides of one member.
     */
    @GetMapping("/admin/users/{username}/permissions")
    public UserPermissionsDto userPermissions(@PathVariable String username,
            @AuthenticationPrincipal UserDetails principal) {
        permissionService.require(principal.getUsername(), PermissionCatalog.ADMIN_PERMISSIONS);
        return permissionService.effectiveFor(username);
    }

    /**
     * Replaces the permission overrides of one member.
     */
    @PutMapping("/admin/users/{username}/permissions")
    @StepUp
    public UserPermissionsDto setUserPermissions(@PathVariable String username,
            @AuthenticationPrincipal UserDetails principal, @Valid @RequestBody PermissionsRequest request) {
        permissionService.require(principal.getUsername(), PermissionCatalog.ADMIN_PERMISSIONS);
        permissionService.applyOverrides(username, principal.getUsername(), request.grants());
        return permissionService.effectiveFor(username);
    }

    /**
     * Pin toggles of a message live next to the other post tools.
     */
    @PostMapping("/posts/{id}/pin")
    public PinResultDto togglePin(@PathVariable long id, @AuthenticationPrincipal UserDetails principal) {
        return postModerationService.togglePin(id, principal.getUsername());
    }

    /**
     * Staff quick action: flags a message as spam into the review queue.
     * Requires the posts permission, like the pin toggle next to it.
     */
    @PostMapping("/posts/{id}/spam")
    public ReportDto flagSpam(@PathVariable long id, @AuthenticationPrincipal UserDetails principal) {
        permissionService.require(principal.getUsername(), PermissionCatalog.POSTS);
        return moderationService.flagSpam(id, principal.getUsername());
    }
}
