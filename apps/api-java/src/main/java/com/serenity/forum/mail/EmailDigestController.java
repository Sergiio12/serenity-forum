package com.serenity.forum.mail;

import com.serenity.forum.moderation.PermissionCatalog;
import com.serenity.forum.moderation.PermissionService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * The weekly digest by mail (ADR 0024). {@code /confirm} and {@code /unsubscribe}
 * are public on purpose: they are the links inside the mails, and the person
 * clicking them may well not be logged in on that device.
 */
@RestController
@RequestMapping("/api")
public class EmailDigestController {

    private final EmailDigestService digests;
    private final EmailDigestScheduler scheduler;
    private final PermissionService permissions;

    public EmailDigestController(EmailDigestService digests, EmailDigestScheduler scheduler,
            PermissionService permissions) {
        this.digests = digests;
        this.scheduler = scheduler;
        this.permissions = permissions;
    }

    /** Where the member stands: whether mail exists here at all, and off / pending / active. */
    @GetMapping("/digest")
    public EmailDigestStateDto state(@AuthenticationPrincipal UserDetails principal) {
        return digests.state(principal.getUsername());
    }

    /** Asks for the digest; a confirmation link is mailed. 409 when the installation has no mail. */
    @PostMapping("/digest")
    @ResponseStatus(HttpStatus.ACCEPTED)
    public EmailDigestStateDto subscribe(@AuthenticationPrincipal UserDetails principal) {
        return digests.subscribe(principal.getUsername());
    }

    /** Opt-out from Settings. */
    @DeleteMapping("/digest")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unsubscribeOwn(@AuthenticationPrincipal UserDetails principal) {
        digests.unsubscribeOwn(principal.getUsername());
    }

    /** The link in the confirmation mail. Public. */
    @PostMapping("/digest/confirm")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void confirm(@Valid @RequestBody MailTokenRequest request) {
        digests.confirm(request.token());
    }

    /** The link in every digest. Public, idempotent. */
    @PostMapping("/digest/unsubscribe")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void unsubscribe(@Valid @RequestBody MailTokenRequest request) {
        digests.unsubscribe(request.token());
    }

    /** Runs the weekly job now, for the operator. Same six-day gap as the schedule. Administrators only. */
    @PostMapping("/admin/digest/run")
    public DigestRunReportDto run(@AuthenticationPrincipal UserDetails principal) {
        permissions.require(principal.getUsername(), PermissionCatalog.ADMIN_PERMISSIONS);
        return scheduler.run();
    }
}
