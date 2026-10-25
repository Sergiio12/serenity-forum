package com.serenity.forum.observability;

import com.serenity.forum.mail.MailMetrics;
import com.serenity.forum.search.SearchIndexRebuilder;
import com.serenity.forum.search.SearchMetrics;
import org.springframework.stereotype.Component;

import javax.sql.DataSource;

/**
 * The process-local counters of the subsystems that {@code GET /api/metrics}
 * exposes besides HTTP and the JVM (B-59): the connection pool, the search
 * index, the outbound mail and the CSP reports. One bean so the controller keeps a readable
 * constructor as the list grows.
 */
@Component
public record MetricSources(DataSource dataSource, SearchMetrics search, SearchIndexRebuilder rebuilder,
        MailMetrics mail, CspReportMetrics csp) {
}
