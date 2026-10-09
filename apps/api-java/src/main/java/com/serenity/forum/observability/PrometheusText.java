package com.serenity.forum.observability;

import java.util.Locale;

/**
 * Writes the Prometheus text exposition format (version 0.0.4) by hand: a
 * {@code # HELP} and a {@code # TYPE} line per family and one sample per
 * line. The format is small enough that a library would cost more than it
 * saves (R27), and writing it here keeps the metric names in one place.
 */
final class PrometheusText {

    static final String CONTENT_TYPE = "text/plain; version=0.0.4; charset=utf-8";

    private final StringBuilder out = new StringBuilder(2048);

    PrometheusText counter(String name, String help) {
        return family(name, "counter", help);
    }

    PrometheusText gauge(String name, String help) {
        return family(name, "gauge", help);
    }

    PrometheusText sample(String name, double value) {
        out.append(name).append(' ').append(number(value)).append('\n');
        return this;
    }

    PrometheusText sample(String name, String labelName, String labelValue, double value) {
        out.append(name).append('{').append(labelName).append("=\"").append(escape(labelValue)).append("\"} ")
                .append(number(value)).append('\n');
        return this;
    }

    String render() {
        return out.toString();
    }

    private PrometheusText family(String name, String type, String help) {
        out.append("# HELP ").append(name).append(' ').append(escapeHelp(help)).append('\n');
        out.append("# TYPE ").append(name).append(' ').append(type).append('\n');
        return this;
    }

    static String number(double value) {
        if (value == Math.rint(value) && Math.abs(value) < 1e15) {
            return Long.toString((long) value);
        }
        return String.format(Locale.ROOT, "%.6f", value);
    }

    static String escape(String value) {
        return value.replace("\\", "\\\\").replace("\"", "\\\"").replace("\n", "\\n");
    }

    private static String escapeHelp(String value) {
        return value.replace("\\", "\\\\").replace("\n", "\\n");
    }
}
