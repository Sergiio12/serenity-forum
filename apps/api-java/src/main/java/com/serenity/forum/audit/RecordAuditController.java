package com.serenity.forum.audit;

import com.serenity.forum.common.PageResponse;
import org.springframework.data.domain.Page;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.util.List;

/**
 * Audit sections of the administration panel: the deleted rows, the card of one
 * record and what changed inside a window of time.
 *
 * <p>Every route is a read and every route is for administrators only. There is no
 * write here: neither restoring nor purging belongs to the trail (ADR 0006).</p>
 */
@RestController
@RequestMapping("/api/admin/records")
public class RecordAuditController {

    private final RecordAuditService records;

    public RecordAuditController(RecordAuditService records) {
        this.records = records;
    }

    /**
     * What can be inspected, for the selector of the panel.
     */
    @GetMapping("/entities")
    public List<RecordEntityDto> entities(@AuthenticationPrincipal UserDetails principal) {
        return records.entities(principal.getUsername());
    }

    /**
     * Deleted rows of one entity, newest deletion first.
     *
     * @param entity table name taken from {@code /entities}
     * @param actor  username of whoever deleted, optional
     * @param since  inclusive lower bound (ISO-8601), optional
     */
    @GetMapping("/deleted")
    public PageResponse<RecordAuditDto> deleted(@AuthenticationPrincipal UserDetails principal,
            @RequestParam String entity,
            @RequestParam(required = false) String actor,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant since,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size) {
        Page<RecordAuditDto> rows = records.deleted(principal.getUsername(), entity, actor, since, page, size);
        return PageResponse.from(rows);
    }

    /**
     * Rows modified since an instant, deleted or not, newest first.
     */
    @GetMapping("/changes")
    public List<RecordAuditDto> changes(@AuthenticationPrincipal UserDetails principal,
            @RequestParam String entity,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant since,
            @RequestParam(defaultValue = "100") int limit) {
        return records.changes(principal.getUsername(), entity, since, limit);
    }

    /**
     * The audit card of one row, whether the board can still load it or not.
     */
    @GetMapping("/{entity}/{id}")
    public RecordAuditDto record(@AuthenticationPrincipal UserDetails principal,
            @PathVariable String entity, @PathVariable long id) {
        return records.record(principal.getUsername(), entity, id);
    }

    /**
     * The revisions of one row: every version with its author and its instant.
     */
    @GetMapping("/{entity}/{id}/history")
    public List<RecordRevisionDto> history(@AuthenticationPrincipal UserDetails principal,
            @PathVariable String entity, @PathVariable long id,
            @RequestParam(defaultValue = "50") int limit) {
        return records.history(principal.getUsername(), entity, id, limit);
    }
}
