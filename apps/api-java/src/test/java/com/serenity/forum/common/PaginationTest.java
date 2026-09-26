package com.serenity.forum.common;

import org.junit.jupiter.api.Test;
import org.springframework.data.domain.Pageable;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * The clamps every listing shares: a client can ask for any page number or
 * size and the request that reaches the database is always valid.
 */
class PaginationTest {

    @Test
    void sizeIsClampedBetweenOneAndTheCeiling() {
        assertThat(Pagination.pageSize(-5)).isEqualTo(1);
        assertThat(Pagination.pageSize(0)).isEqualTo(1);
        assertThat(Pagination.pageSize(15)).isEqualTo(15);
        assertThat(Pagination.pageSize(1000)).isEqualTo(Pagination.MAX_PAGE_SIZE);
        assertThat(Pagination.pageSize(Integer.MAX_VALUE)).isEqualTo(Pagination.MAX_PAGE_SIZE);
    }

    @Test
    void pageNumberIsClampedBetweenZeroAndTheCeiling() {
        assertThat(Pagination.pageNumber(-1)).isZero();
        assertThat(Pagination.pageNumber(7)).isEqualTo(7);
        assertThat(Pagination.pageNumber(Integer.MAX_VALUE)).isEqualTo(Pagination.MAX_PAGE);
    }

    @Test
    void theLargestPageAtTheLargestSizeStillFitsTheOffset() {
        // Spring Data rejects an offset above Integer.MAX_VALUE; the clamp
        // exists so that the worst request a client can make stays below it.
        Pageable worst = Pagination.limited(Integer.MAX_VALUE, Integer.MAX_VALUE);
        assertThat(worst.getOffset()).isLessThanOrEqualTo(Integer.MAX_VALUE);
        assertThat(worst.getPageSize()).isEqualTo(Pagination.MAX_PAGE_SIZE);
        assertThat(worst.getPageNumber()).isEqualTo(Pagination.MAX_PAGE);
    }

    @Test
    void firstRowsIsAlwaysAValidFirstPage() {
        assertThat(Pagination.firstRows(-1).getPageSize()).isEqualTo(1);
        assertThat(Pagination.firstRows(0).getPageNumber()).isZero();
        assertThat(Pagination.firstRows(24).getPageSize()).isEqualTo(24);
        assertThat(Pagination.firstRows(500).getPageSize()).isEqualTo(Pagination.MAX_PAGE_SIZE);
    }
}
