package com.serenity.forum.observability;

import com.serenity.forum.common.PageResponse;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.security.Principal;

/**
 * Administration of the unified event journal. Staff eyes only; the service
 * enforces the administrator role.
 */
@RestController
@RequestMapping("/api/system/events")
public class EventJournalController {

    private final EventJournalService journal;

    public EventJournalController(EventJournalService journal) {
        this.journal = journal;
    }

    /**
     * Filtered listing of journal entries, newest first: level, channel,
     * actor, client address, correlation identifier and free text.
     */
    @GetMapping
    @java.lang.SuppressWarnings("checkstyle:ParameterNumber")
    public ResponseEntity<PageResponse<JournalDtos.JournalEventDto>> list(Principal principal,
            @RequestParam(required = false) String level,
            @RequestParam(required = false) String channel,
            @RequestParam(required = false) String actor,
            @RequestParam(required = false) String ip,
            @RequestParam(required = false) String correlation,
            @RequestParam(required = false) String term,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        JournalDtos.JournalFilter filter = new JournalDtos.JournalFilter(level, channel, actor, ip,
                correlation, term);
        return ResponseEntity.ok(PageResponse.from(journal.search(principal.getName(), filter, page, size)));
    }
}
