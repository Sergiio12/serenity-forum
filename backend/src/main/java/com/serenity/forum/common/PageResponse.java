package com.serenity.forum.common;

import org.springframework.data.domain.Page;

/**
 * Stable JSON envelope for paginated results, independent of Spring's {@link Page} serialization.
 *
 * @param <T> type of the page items
 */
public record PageResponse<T>(Iterable<T> items, int page, int size, long totalElements, int totalPages) {

    /**
     * Maps a Spring {@link Page} into this envelope.
     */
    public static <T> PageResponse<T> from(Page<T> page) {
        return new PageResponse<>(page.getContent(), page.getNumber(), page.getSize(),
                page.getTotalElements(), page.getTotalPages());
    }
}
