package com.serenity.forum.moderation;

import java.util.List;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Batch verdict over a set of queued reports.
 *
 * @param ids    identifiers of the reports to close, duplicates are ignored
 * @param action resolve or dismiss all of them
 * @param note   optional shared explanation, stored and notified per report
 */
public record BulkReportRequest(
        @NotEmpty(message = "Selecciona al menos una denuncia.")
        @Size(max = 50, message = "Como mucho 50 denuncias por lote.")
        List<Long> ids,

        @NotNull(message = "Indica si resolver o descartar.")
        BulkReportAction action,

        @Size(max = 400)
        String note) {
}
