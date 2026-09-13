package com.serenity.forum.observability;

import com.serenity.forum.common.PageResponse;

import java.security.Principal;

import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Administration of the persisted incidents. Staff eyes only; the service
 * enforces the administrator role.
 */
@RestController
@RequestMapping("/api/system/logs")
public class SystemLogController {

    private final SystemLogService systemLogService;

    public SystemLogController(SystemLogService systemLogService) {
        this.systemLogService = systemLogService;
    }

    /**
     * Filtered listing of incidents.
     */
    @GetMapping
    public ResponseEntity<PageResponse<SystemLogDtos.SystemLogDto>> list(Principal principal,
            @RequestParam(required = false) String level,
            @RequestParam(required = false) String source,
            @RequestParam(defaultValue = "false") boolean openOnly,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ResponseEntity
                .ok(PageResponse.from(systemLogService.search(principal.getName(), level, source,
                        openOnly, page, size)));
    }

    /**
     * Dashboard of the last 24 hours.
     */
    @GetMapping("/stats")
    public ResponseEntity<SystemLogDtos.SystemLogStats> stats(Principal principal) {
        return ResponseEntity.ok(systemLogService.stats(principal.getName()));
    }

    /**
     * Marks one incident as reviewed.
     */
    @PostMapping("/{id}/resolve")
    public ResponseEntity<SystemLogDtos.SystemLogDto> resolve(Principal principal,
            @PathVariable long id) {
        return ResponseEntity.ok(systemLogService.resolve(principal.getName(), id));
    }

    /**
     * Closes every open incident.
     */
    @PostMapping("/resolve-all")
    public ResponseEntity<SystemLogDtos.ResolveResult> resolveAll(Principal principal) {
        int resolved = systemLogService.resolveAll(principal.getName());
        return ResponseEntity.ok(new SystemLogDtos.ResolveResult(resolved));
    }
}
