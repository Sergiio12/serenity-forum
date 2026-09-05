package com.serenity.forum.moderation;

import com.serenity.forum.common.ForbiddenException;
import com.serenity.forum.common.PageResponse;
import com.serenity.forum.user.ForumUser;
import com.serenity.forum.user.SelfDto;
import com.serenity.forum.user.UserRepository;
import com.serenity.forum.common.NotFoundException;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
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
 * Moderation endpoints: report queue, audit trail and member administration.
 * Staff-only checks live in the services so every entry point stays audited.
 */
@RestController
@RequestMapping("/api")
public class ModerationController {

    private final ModerationService moderationService;
    private final UserAdminService userAdminService;
    private final UserRepository userRepository;

    public ModerationController(ModerationService moderationService, UserAdminService userAdminService,
            UserRepository userRepository) {
        this.moderationService = moderationService;
        this.userAdminService = userAdminService;
        this.userRepository = userRepository;
    }

    /**
     * Files a complaint about a message.
     */
    @PostMapping("/reports")
    @ResponseStatus(HttpStatus.CREATED)
    public ReportDto createReport(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody CreateReportRequest request) {
        return moderationService.create(principal.getUsername(), request);
    }

    /**
     * Lists the moderation queue (optionally by status). Staff only.
     */
    @GetMapping("/reports")
    public PageResponse<ReportDto> listReports(@AuthenticationPrincipal UserDetails principal,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "15") int size) {
        requireStaff(principal.getUsername());
        return moderationService.list(status, page, size);
    }

    /**
     * Resolves a report: the reported content broke the rules. Staff only.
     */
    @PostMapping("/reports/{id}/resolve")
    public ReportDto resolveReport(@PathVariable long id, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody ResolutionRequest request) {
        return moderationService.resolve(id, principal.getUsername(), request.note());
    }

    /**
     * Dismisses a report: the reviewed content was fine. Staff only.
     */
    @PostMapping("/reports/{id}/dismiss")
    public ReportDto dismissReport(@PathVariable long id, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody ResolutionRequest request) {
        return moderationService.dismiss(id, principal.getUsername(), request.note());
    }

    /**
     * Lists the moderation history of one member. Staff only.
     */
    @GetMapping("/moderation/users/{username}/history")
    public List<LogEntryDto> memberHistory(@PathVariable String username,
            @AuthenticationPrincipal UserDetails principal) {
        requireStaff(principal.getUsername());
        return userAdminService.history(username);
    }

    /**
     * Returns the staff audit trail. Staff only.
     */
    @GetMapping("/moderation/log")
    public PageResponse<LogEntryDto> log(@AuthenticationPrincipal UserDetails principal,
            @RequestParam(defaultValue = "0") int page, @RequestParam(defaultValue = "15") int size) {
        requireStaff(principal.getUsername());
        return moderationService.listLog(page, size);
    }

    /**
     * Returns the moderation dashboard counters. Staff only.
     */
    @GetMapping("/moderation/overview")
    public ModerationOverviewDto overview(@AuthenticationPrincipal UserDetails principal) {
        requireStaff(principal.getUsername());
        return moderationService.overview();
    }

    /**
     * Suspends a member account. Staff only, hierarchy rules apply.
     */
    @PostMapping("/moderation/users/{username}/ban")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void ban(@PathVariable String username, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody BanRequest request) {
        userAdminService.ban(username, principal.getUsername(), request.reason());
    }

    /**
     * Lifts a member suspension. Staff only, hierarchy rules apply.
     */
    @PostMapping("/moderation/users/{username}/unban")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unban(@PathVariable String username, @AuthenticationPrincipal UserDetails principal) {
        userAdminService.unban(username, principal.getUsername());
    }

    /**
     * Silences a member for a bounded period. Staff only, hierarchy rules apply.
     */
    @PostMapping("/moderation/users/{username}/mute")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void mute(@PathVariable String username, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody MuteRequest request) {
        userAdminService.mute(username, principal.getUsername(), request.hours(), request.reason());
    }

    /**
     * Lifts a silence. Staff only, hierarchy rules apply.
     */
    @PostMapping("/moderation/users/{username}/unmute")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unmute(@PathVariable String username, @AuthenticationPrincipal UserDetails principal) {
        userAdminService.unmute(username, principal.getUsername());
    }

    /**
     * Changes the role of a member. Administrator only.
     */
    @PutMapping("/moderation/users/{username}/role")
    public SelfDto changeRole(@PathVariable String username, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody RoleRequest request) {
        return userAdminService.changeRole(username, principal.getUsername(), request.role());
    }

    private void requireStaff(String username) {
        ForumUser user = userRepository.findByUsername(username)
                .orElseThrow(() -> new NotFoundException("Usuario", username));
        if (!user.isStaff()) {
            throw new ForbiddenException("Solo el equipo de moderación puede acceder a la cola de revisión.");
        }
    }
}
