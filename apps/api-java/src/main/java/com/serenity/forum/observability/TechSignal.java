package com.serenity.forum.observability;

/**
 * One technical signal on its way to the external audit service.
 *
 * <p>This is the whole payload that crosses the boundary. It carries values and
 * no references: no user identifier, no foreign key, nothing that only makes
 * sense inside the forum's own schema. The audit service cannot read this
 * database and must not need to.
 *
 * <p>It is deliberately a flat record rather than a builder: the fields are the
 * contract with the Rust service, and a builder would let a caller skip one
 * without the compiler noticing.
 *
 * @param level one of DEBUG, INFO, WARN, ERROR
 * @param source which component raised it, such as {@code api} or {@code security}
 * @param message one-line summary, the thing a person reads in a list
 * @param detail extended detail: a stack trace, an error body. May be null.
 * @param actor the user involved, when there was one. May be null.
 * @param path the request path that failed. May be null.
 * @param httpMethod the HTTP method, when applicable. May be null.
 * @param httpStatus the HTTP status, when applicable. May be null.
 * @param correlationId the request correlation from {@link ObservabilityContext}.
 *        This is what lets a single request be followed across several signals.
 * @param host the instance that raised it, for deployments with more than one
 */
public record TechSignal(String level, String source, String message, String detail, String actor,
        String path, String httpMethod, Integer httpStatus, String correlationId, String host) {

    /** Widest message the audit service stores; longer values are trimmed here. */
    public static final int MAX_MESSAGE = 500;

    /** Widest detail the audit service stores. */
    public static final int MAX_DETAIL = 4000;

    /** Widest path the audit service stores. */
    public static final int MAX_PATH = 300;

    /**
     * Returns a copy with every field trimmed to the width the audit service
     * accepts.
     *
     * <p>Trimming happens on this side of the boundary rather than the other so
     * that a stack trace cannot be used to make the service reject the whole
     * batch. The alternative — letting the service refuse it — would mean the
     * loudest failures are the ones that get lost.
     */
    public TechSignal trimmed() {
        return new TechSignal(level, trim(source, 40, "api"), trim(message, MAX_MESSAGE, "sin mensaje"),
                trim(detail, MAX_DETAIL, null), trim(actor, 120, null), trim(path, MAX_PATH, null),
                trim(httpMethod, 10, null), httpStatus, trim(correlationId, 64, null),
                trim(host, 64, null));
    }

    /**
     * The level, normalised to the four the audit service accepts.
     *
     * <p>Anything else becomes INFO rather than being rejected: the service's
     * schema has a CHECK constraint on this column, and sending a level it does
     * not know would drop the signal entirely.
     */
    public String normalizedLevel() {
        if (level == null) {
            return "INFO";
        }
        String upper = level.trim().toUpperCase(java.util.Locale.ROOT);
        return switch (upper) {
            case "DEBUG", "INFO", "WARN", "ERROR" -> upper;
            default -> "INFO";
        };
    }

    private static String trim(String value, int max, String fallback) {
        if (value == null || value.isBlank()) {
            return fallback;
        }
        String clean = value.trim();
        return clean.length() <= max ? clean : clean.substring(0, max);
    }
}
