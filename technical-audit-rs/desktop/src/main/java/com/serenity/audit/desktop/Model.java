package com.serenity.audit.desktop;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Tipos de dominio de la aplicación, leídos del JSON del servicio.
 *
 * <p>Son registros inmutables: la interfaz los pinta y no los muta. Cada fábrica {@code from} lee
 * un mapa con tolerancia —un campo ausente es {@code null} o cero—, porque el servicio omite las
 * claves que no aplican en vez de mandarlas como {@code null}.
 */
public final class Model {

    private Model() {
    }

    /**
     * Un incidente técnico.
     *
     * @param id identificador
     * @param level nivel
     * @param source componente
     * @param message mensaje
     * @param detail detalle extendido, o {@code null}
     * @param actor usuario implicado, o {@code null}
     * @param path ruta HTTP, o {@code null}
     * @param httpMethod método, o {@code null}
     * @param httpStatus estado HTTP, o {@code null}
     * @param correlationId correlación, o {@code null}
     * @param host instancia, o {@code null}
     * @param createdAt segundos de época
     * @param resolved si está resuelto
     * @param resolvedBy quién lo resolvió, o {@code null}
     * @param resolvedAt cuándo, o {@code null}
     */
    public record Incident(long id, String level, String source, String message, String detail, String actor,
                           String path, String httpMethod, Long httpStatus, String correlationId, String host,
                           long createdAt, boolean resolved, String resolvedBy, Long resolvedAt) {

        /**
         * Lee un incidente del JSON del servicio.
         *
         * @param raw el objeto
         * @return el incidente
         */
        public static Incident from(Map<String, Object> raw) {
            return new Incident(
                    Json.num(raw, "id", 0),
                    Json.str(raw, "level"),
                    Json.str(raw, "source"),
                    Json.str(raw, "message"),
                    Json.str(raw, "detail"),
                    Json.str(raw, "actor"),
                    Json.str(raw, "path"),
                    Json.str(raw, "http_method"),
                    Json.optNum(raw, "http_status"),
                    Json.str(raw, "correlation_id"),
                    Json.str(raw, "host"),
                    Json.num(raw, "created_at", 0),
                    Json.bool(raw, "resolved"),
                    Json.str(raw, "resolved_by"),
                    Json.optNum(raw, "resolved_at"));
        }

        /**
         * Lee una lista de incidentes.
         *
         * @param raw la lista de objetos
         * @return los incidentes, en el mismo orden
         */
        public static List<Incident> list(List<Object> raw) {
            List<Incident> out = new ArrayList<>(raw.size());
            for (Object item : raw) {
                out.add(from(Json.obj(item)));
            }
            return out;
        }

        /**
         * El incidente como mapa, para copiarlo como JSON.
         *
         * @return un mapa con las claves del servicio, sin las nulas
         */
        public Map<String, Object> toMap() {
            Map<String, Object> map = new LinkedHashMap<>();
            map.put("id", id);
            map.put("level", level);
            map.put("source", source);
            map.put("message", message);
            map.put("created_at", createdAt);
            map.put("resolved", resolved);
            putIf(map, "detail", detail);
            putIf(map, "actor", actor);
            putIf(map, "path", path);
            putIf(map, "http_method", httpMethod);
            putIf(map, "http_status", httpStatus);
            putIf(map, "correlation_id", correlationId);
            putIf(map, "host", host);
            putIf(map, "resolved_by", resolvedBy);
            putIf(map, "resolved_at", resolvedAt);
            return map;
        }

        private static void putIf(Map<String, Object> map, String key, Object value) {
            if (value != null) {
                map.put(key, value);
            }
        }
    }

    /**
     * Una barra del histograma: ventana, nivel y cuenta.
     *
     * @param start segundo en que empieza la ventana
     * @param level nivel
     * @param count incidentes
     */
    public record Bucket(long start, String level, long count) {
    }

    /**
     * Un valor de faceta.
     *
     * @param value el valor
     * @param count cuántos incidentes lo tienen
     */
    public record FacetValue(String value, long count) {
    }

    /**
     * Una faceta: el campo y sus valores más frecuentes.
     *
     * @param field el campo ({@code level}, {@code source}, {@code status}, {@code host})
     * @param values los valores
     */
    public record Facet(String field, List<FacetValue> values) {
    }

    /**
     * Una cláusula de la consulta, tal como la interpretó el servidor.
     *
     * @param label etiqueta corta para la píldora
     * @param text texto canónico que la reproduce
     * @param negated si está negada
     */
    public record Clause(String label, String text, boolean negated) {
    }

    /**
     * Una vista guardada.
     *
     * @param id identificador
     * @param name nombre
     * @param query consulta
     * @param range intervalo
     * @param createdBy quién la guardó
     */
    public record View(long id, String name, String query, String range, String createdBy) {

        /**
         * Lee una vista del JSON.
         *
         * @param raw el objeto
         * @return la vista
         */
        public static View from(Map<String, Object> raw) {
            return new View(Json.num(raw, "id", 0), Json.str(raw, "name"), Json.str(raw, "query"),
                    Json.str(raw, "range"), Json.str(raw, "created_by"));
        }
    }

    /**
     * La última muestra de una métrica.
     *
     * @param name nombre
     * @param value valor
     * @param unit unidad
     * @param at segundos de época
     * @param host instancia, o {@code null}
     */
    public record MetricLatest(String name, double value, String unit, long at, String host) {

        /**
         * Lee una muestra del JSON.
         *
         * @param raw el objeto
         * @return la muestra
         */
        public static MetricLatest from(Map<String, Object> raw) {
            return new MetricLatest(Json.str(raw, "name"), Json.real(raw, "value", 0), Json.str(raw, "unit"),
                    Json.num(raw, "at", 0), Json.str(raw, "host"));
        }
    }

    /**
     * Un punto de una serie.
     *
     * @param at segundos de época
     * @param value valor
     */
    public record Point(long at, double value) {
    }

    /**
     * El resultado completo de una búsqueda.
     *
     * @param total filas sin paginar
     * @param offset filas saltadas
     * @param from principio de la ventana
     * @param to fin de la ventana
     * @param bucket ancho de barra en segundos
     * @param query texto canónico
     * @param clauses cláusulas interpretadas
     * @param byLevel recuento por nivel en la ventana
     * @param histogram barras
     * @param facets facetas
     * @param items la página
     */
    public record SearchResult(long total, long offset, long from, long to, long bucket, String query,
                               List<Clause> clauses, Map<String, Long> byLevel, List<Bucket> histogram,
                               List<Facet> facets, List<Incident> items) {

        /**
         * Lee el cuerpo de {@code /api/search}.
         *
         * @param raw el objeto
         * @return el resultado
         */
        public static SearchResult from(Map<String, Object> raw) {
            List<Clause> clauses = new ArrayList<>();
            for (Object item : Json.list(raw.get("clauses"))) {
                Map<String, Object> clause = Json.obj(item);
                clauses.add(new Clause(Json.str(clause, "label"), Json.str(clause, "text"),
                        Json.bool(clause, "negated")));
            }
            Map<String, Long> byLevel = new LinkedHashMap<>();
            for (Object item : Json.list(raw.get("by_level"))) {
                Map<String, Object> entry = Json.obj(item);
                byLevel.put(Json.str(entry, "level"), Json.num(entry, "count", 0));
            }
            List<Bucket> histogram = new ArrayList<>();
            for (Object item : Json.list(raw.get("histogram"))) {
                Map<String, Object> bucket = Json.obj(item);
                histogram.add(new Bucket(Json.num(bucket, "start", 0), Json.str(bucket, "level"),
                        Json.num(bucket, "count", 0)));
            }
            List<Facet> facets = new ArrayList<>();
            for (Object item : Json.list(raw.get("facets"))) {
                Map<String, Object> facet = Json.obj(item);
                List<FacetValue> values = new ArrayList<>();
                for (Object entry : Json.list(facet.get("values"))) {
                    Map<String, Object> value = Json.obj(entry);
                    values.add(new FacetValue(Json.str(value, "value"), Json.num(value, "count", 0)));
                }
                facets.add(new Facet(Json.str(facet, "field"), values));
            }
            return new SearchResult(Json.num(raw, "total", 0), Json.num(raw, "offset", 0), Json.num(raw, "from", 0),
                    Json.num(raw, "to", 0), Json.num(raw, "bucket", 1), Json.str(raw, "query"), clauses, byLevel,
                    histogram, facets, Incident.list(Json.list(raw.get("items"))));
        }
    }
}
