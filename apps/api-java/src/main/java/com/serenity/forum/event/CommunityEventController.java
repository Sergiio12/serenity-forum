package com.serenity.forum.event;

import com.serenity.forum.common.PageResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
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

/** REST surface for the community calendar. */
@RestController
@RequestMapping("/api/events")
public class CommunityEventController {

    private static final String DEFAULT_SIZE = "50";

    private final CommunityEventService eventService;
    private final CommunityEventIcsService icsService;

    public CommunityEventController(CommunityEventService eventService, CommunityEventIcsService icsService) {
        this.eventService = eventService;
        this.icsService = icsService;
    }

    /**
     * Subscription feed for calendar clients. It is public like the monthly
     * agenda and intentionally has a more specific path than {@code /{ref}}.
     */
    @GetMapping(value = "/calendar.ics", produces = "text/calendar;charset=UTF-8")
    public ResponseEntity<String> ics() {
        return ResponseEntity.ok()
                .contentType(MediaType.parseMediaType("text/calendar;charset=UTF-8"))
                .header("Content-Disposition", "inline; filename=serenity-community-calendar.ics")
                .header(HttpHeaders.VARY, HttpHeaders.ACCEPT_LANGUAGE)
                .body(icsService.render());
    }

    /** Lists the selected UTC month; guests may read it. */
    @GetMapping
    public PageResponse<CommunityEventDto> list(
            @RequestParam(required = false) @Min(2000) @Max(2100) Integer year,
            @RequestParam(required = false) @Min(1) @Max(12) Integer month,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = DEFAULT_SIZE) int size) {
        return eventService.list(year, month, page, size);
    }

    /** Reads a single entry by its public reference. */
    @GetMapping("/{ref}")
    public CommunityEventDto get(@PathVariable String ref) {
        return eventService.get(ref);
    }

    /** Publishes an entry; only STAFF and ADMIN accounts may do so. */
    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public CommunityEventDto create(@AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody CreateCommunityEventRequest request) {
        return eventService.create(principal == null ? null : principal.getUsername(), request);
    }

    /** Edits an entry; only STAFF and ADMIN accounts may do so. */
    @PutMapping("/{ref}")
    public CommunityEventDto update(@PathVariable String ref, @AuthenticationPrincipal UserDetails principal,
            @Valid @RequestBody UpdateCommunityEventRequest request) {
        return eventService.update(principal == null ? null : principal.getUsername(), ref, request);
    }

    /** Soft-deletes an entry so its audit history is retained. */
    @DeleteMapping("/{ref}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void delete(@PathVariable String ref, @AuthenticationPrincipal UserDetails principal) {
        eventService.delete(principal == null ? null : principal.getUsername(), ref);
    }
}
