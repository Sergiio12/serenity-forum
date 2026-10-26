package com.serenity.forum.export;

import com.serenity.forum.security.StepUp;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.userdetails.UserDetails;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.time.ZoneOffset;

/**
 * Download of the member's own data as a JSON document.
 */
@RestController
@RequestMapping("/api/members/me")
public class MemberExportController {

    private final MemberExportService exports;

    public MemberExportController(MemberExportService exports) {
        this.exports = exports;
    }

    /**
     * Everything the signed-in member gave the board, as an attachment the
     * browser saves. The cache headers make sure no proxy keeps a copy.
     */
    @GetMapping("/export")
    @StepUp
    public ResponseEntity<MemberExportDto> export(@AuthenticationPrincipal UserDetails principal) {
        MemberExportDto export = exports.export(principal.getUsername());
        String filename = "serenity-" + principal.getUsername() + "-" + LocalDate.now(ZoneOffset.UTC) + ".json";
        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_JSON)
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(filename).build().toString())
                .header(HttpHeaders.CACHE_CONTROL, "no-store, private")
                .body(export);
    }
}
