package com.serenity.forum.observability;

/**
 * One metric sample on its way to the external audit service.
 *
 * <p>The counterpart of {@link TechSignal} for measurements instead of events.
 * The same rule applies: values only, no references, nothing that only makes
 * sense inside the forum's schema. The audit service cannot read this database
 * and must not need to.
 *
 * <p>The instant is deliberately absent. A sample is taken when the collector
 * builds its snapshot and stamped by the sender on the way out, so every point
 * of one batch shares a coherent instant instead of drifting by the time each
 * measurement took.
 *
 * @param name the series this point belongs to, such as {@code jvm.memory.heap.used}.
 *        The audit service groups by this string, so a name that embeds a
 *        variable part —an id, a path— would create one series per value and
 *        make the store grow without bound.
 * @param value the measurement, as a double because the service stores one
 *        numeric column and a sample is either a count or a magnitude
 * @param unit what the number counts: {@code 1}, {@code ms}, {@code bytes},
 *        {@code s}. It travels with every point so a reader never has to guess
 *        whether 300 is milliseconds or bytes.
 * @param host the instance that measured it, for deployments with more than one.
 *        May be null.
 */
public record TechMetric(String name, double value, String unit, String host) {

    /** Widest series name the audit service stores. */
    public static final int MAX_NAME = 120;

    /** Unit for a plain count, which has no dimension. */
    public static final String COUNT = "1";

    /**
     * A sample of a dimensionless count.
     *
     * @param name the series
     * @param value the count
     * @return the sample
     */
    public static TechMetric count(String name, long value) {
        return new TechMetric(name, value, COUNT, null);
    }

    /**
     * A sample of a magnitude in bytes.
     *
     * @param name the series
     * @param value the magnitude
     * @return the sample
     */
    public static TechMetric bytes(String name, long value) {
        return new TechMetric(name, value, "bytes", null);
    }

    /**
     * A sample in milliseconds.
     *
     * @param name the series
     * @param value the magnitude
     * @return the sample
     */
    public static TechMetric millis(String name, double value) {
        return new TechMetric(name, value, "ms", null);
    }

    /**
     * Returns a copy with the series name trimmed to the width the service
     * accepts.
     *
     * <p>Trimming happens here rather than at the boundary so that one long name
     * cannot make the service reject a whole batch, which would take the rest of
     * the measurements with it.
     *
     * @return this sample, or one with a shorter name
     */
    public TechMetric trimmed() {
        if (name == null) {
            throw new IllegalArgumentException("Una métrica sin nombre no se puede enviar");
        }
        String clean = name.trim();
        return clean.length() <= MAX_NAME ? this : new TechMetric(clean.substring(0, MAX_NAME), value,
                unit, host);
    }
}
