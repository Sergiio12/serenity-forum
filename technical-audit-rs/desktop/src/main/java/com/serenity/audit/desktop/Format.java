package com.serenity.audit.desktop;

import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.util.Locale;

/**
 * Formato de cifras y valores de métricas.
 */
public final class Format {

    private static final DecimalFormat INT = new DecimalFormat("#,##0", symbols());
    private static final DecimalFormat ONE = new DecimalFormat("#,##0.0", symbols());
    private static final DecimalFormat TWO = new DecimalFormat("#,##0.00", symbols());
    private static final String[] BYTE_UNITS = {"B", "KiB", "MiB", "GiB", "TiB"};

    private Format() {
    }

    /** Símbolos fijos —punto de miles, coma decimal— para no depender de los datos de locale del JDK. */
    private static DecimalFormatSymbols symbols() {
        DecimalFormatSymbols symbols = new DecimalFormatSymbols(Locale.ROOT);
        symbols.setGroupingSeparator('.');
        symbols.setDecimalSeparator(',');
        return symbols;
    }

    /**
     * Un entero con separador de miles.
     *
     * @param value el valor
     * @return {@code 12.345}
     */
    public static String count(long value) {
        synchronized (INT) {
            return INT.format(value);
        }
    }

    /**
     * Un número con un decimal y coma decimal.
     *
     * @param value el valor
     * @return {@code 1,5}
     */
    public static String oneDecimal(double value) {
        return decimal(value, ONE);
    }

    private static String decimal(double value, DecimalFormat format) {
        synchronized (format) {
            return format.format(value);
        }
    }

    /**
     * Un valor de métrica con su unidad, escalado a algo legible.
     *
     * @param value el valor
     * @param unit la unidad del servicio ({@code 1}, {@code ms}, {@code s}, {@code bytes})
     * @return {@code {texto, unidad}}
     */
    public static String[] metric(double value, String unit) {
        if ("bytes".equals(unit) || "B".equals(unit)) {
            double x = value;
            int i = 0;
            while (Math.abs(x) >= 1024 && i < BYTE_UNITS.length - 1) {
                x /= 1024;
                i++;
            }
            return new String[] {x >= 100 ? count(Math.round(x)) : decimal(x, ONE), BYTE_UNITS[i]};
        }
        if ("ms".equals(unit) && value >= 10_000) {
            return new String[] {decimal(value / 1000, ONE), "s"};
        }
        if ("s".equals(unit) && value >= 3_600) {
            return new String[] {decimal(value / 3600, ONE), "h"};
        }
        String shownUnit = unit == null || "1".equals(unit) ? "" : unit;
        if (value == Math.rint(value) && Math.abs(value) < 1e15) {
            return new String[] {count((long) value), shownUnit};
        }
        return new String[] {value >= 100 ? count(Math.round(value)) : decimal(value, TWO), shownUnit};
    }

    /**
     * Un valor de métrica en una sola cadena.
     *
     * @param value el valor
     * @param unit la unidad
     * @return {@code 1,5 GiB}
     */
    public static String metricText(double value, String unit) {
        String[] parts = metric(value, unit);
        return parts[1].isEmpty() ? parts[0] : parts[0] + " " + parts[1];
    }

    /**
     * El techo «redondo» de un eje: 5, 10, 20, 25, 50, 100…
     *
     * @param max el máximo de los datos
     * @return un valor mayor o igual, con pocos dígitos significativos
     */
    public static double niceCeil(double max) {
        if (max <= 5) {
            return 5;
        }
        double magnitude = Math.pow(10, Math.floor(Math.log10(max)));
        for (double m : new double[] {1, 2, 2.5, 5, 10}) {
            if (max <= m * magnitude) {
                return m * magnitude;
            }
        }
        return 10 * magnitude;
    }

    /**
     * Entrecomilla un valor para el lenguaje de consulta si hace falta.
     *
     * @param value el valor
     * @return el valor tal cual o entre comillas con escapes
     */
    public static String quote(String value) {
        if (value == null) {
            return "\"\"";
        }
        boolean needs = value.isEmpty() || value.startsWith("-")
                || value.chars().anyMatch(c -> Character.isWhitespace(c) || c == ',' || c == '"');
        if (!needs) {
            return value;
        }
        return "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
    }

    /**
     * Acorta un texto por el final.
     *
     * @param text el texto
     * @param max caracteres máximos
     * @return el texto o su prefijo con «…»
     */
    public static String ellipsis(String text, int max) {
        if (text == null) {
            return "";
        }
        String single = text.replace('\n', ' ').replace('\r', ' ');
        return single.length() <= max ? single : single.substring(0, max - 1) + "…";
    }
}
