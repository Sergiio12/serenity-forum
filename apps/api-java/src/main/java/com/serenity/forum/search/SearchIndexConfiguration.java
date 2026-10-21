package com.serenity.forum.search;

import jakarta.persistence.EntityManagerFactory;
import org.hibernate.engine.spi.SessionFactoryImplementor;
import org.hibernate.event.service.spi.EventListenerRegistry;
import org.hibernate.event.spi.EventType;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.support.JdbcUtils;
import org.springframework.jdbc.support.MetaDataAccessException;

import javax.sql.DataSource;

/**
 * Wires the forum's own search index (ADR 0025): the writer, chosen for the
 * engine behind the data source, and its Hibernate listener, hooked into the
 * entity events of this session factory. No bean here depends on the web
 * layer, so the index follows every write, whoever makes it: a member, the
 * staff, the seed or a scheduled job.
 */
@Configuration
public class SearchIndexConfiguration {

    private static final Logger log = LoggerFactory.getLogger(SearchIndexConfiguration.class);

    @Bean
    public SearchIndexWriter searchIndexWriter(DataSource dataSource) {
        String product;
        try {
            product = JdbcUtils.extractDatabaseMetaData(dataSource, meta -> meta.getDatabaseProductName());
        } catch (MetaDataAccessException e) {
            throw new IllegalStateException("No se pudo leer el motor de la base de datos para el índice.", e);
        }
        SearchSql dialect = SearchSql.forProduct(product);
        log.info("Índice de búsqueda propio: analizador v{} sobre {}", SearchAnalyzer.VERSION, dialect);
        return new SearchIndexWriter(dialect);
    }

    @Bean
    public SearchIndexListener searchIndexListener(EntityManagerFactory entityManagerFactory,
            SearchIndexWriter writer) {
        SearchIndexListener listener = new SearchIndexListener(writer);
        EventListenerRegistry registry = entityManagerFactory.unwrap(SessionFactoryImplementor.class)
                .getServiceRegistry().getService(EventListenerRegistry.class);
        registry.appendListeners(EventType.POST_INSERT, listener);
        registry.appendListeners(EventType.POST_UPDATE, listener);
        registry.appendListeners(EventType.POST_DELETE, listener);
        return listener;
    }
}
