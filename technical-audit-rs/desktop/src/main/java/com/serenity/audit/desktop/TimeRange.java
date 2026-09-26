package com.serenity.audit.desktop;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * El intervalo de tiempo de la consulta, con la misma codificación que la consola web.
 *
 * <p>Un intervalo rápido es una clave ({@code 15m}, {@code 1h}, {@code 6h}, {@code 24h}, {@code 7d},
 * {@code 30d}) y se resuelve contra «ahora» en cada consulta; uno absoluto es {@code abs:desde:hasta}
 * en segundos de época y no se mueve. Las vistas guardadas llevan esta misma cadena, así que una
 * vista guardada desde el navegador se abre igual aquí.
 *
 * @param key la codificación
 */
public record TimeRange(String key) {

    /** Los intervalos rápidos y su duración en segundos. */
    public static final Map<String, Long> QUICK = new LinkedHashMap<>();
    /** Sus etiquetas. */
    public static final Map<String, String> LABEL = new LinkedHashMap<>();

    static {
        QUICK.put("15m", 900L);
        QUICK.put("1h", 3_600L);
        QUICK.put("6h", 21_600L);
        QUICK.put("24h", 86_400L);
        QUICK.put("7d", 604_800L);
        QUICK.put("30d", 2_592_000L);
        LABEL.put("15m", "Últimos 15 minutos");
        LABEL.put("1h", "Última hora");
        LABEL.put("6h", "Últimas 6 horas");
        LABEL.put("24h", "Últimas 24 horas");
        LABEL.put("7d", "Últimos 7 días");
        LABEL.put("30d", "Últimos 30 días");
    }

    private static final DateTimeFormatter FULL = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");
    private static final DateTimeFormatter CLOCK = DateTimeFormatter.ofPattern("HH:mm:ss");
    private static final DateTimeFormatter SHORT = DateTimeFormatter.ofPattern("HH:mm");
    private static final DateTimeFormatter DAY_SHORT = DateTimeFormatter.ofPattern("MM-dd HH:mm");

    /** El intervalo por defecto: la última hora. */
    public static final TimeRange DEFAULT = new TimeRange("1h");

    /**
     * Un intervalo con la clave dada; una clave desconocida vuelve a la última hora.
     *
     * @param key la clave
     * @return el intervalo
     */
    public static TimeRange of(String key) {
        if (key == null || key.isBlank()) {
            return DEFAULT;
        }
        if (QUICK.containsKey(key) || parseAbs(key) != null) {
            return new TimeRange(key);
        }
        return DEFAULT;
    }

    /**
     * Un intervalo absoluto.
     *
     * @param from segundos de época
     * @param to segundos de época
     * @return el intervalo, con los extremos ordenados
     */
    public static TimeRange absolute(long from, long to) {
        return new TimeRange("abs:" + Math.min(from, to) + ":" + Math.max(from, to));
    }

    /**
     * Si es absoluto (no se desplaza con el reloj).
     *
     * @return {@code true} si empieza por {@code abs:}
     */
    public boolean isAbsolute() {
        return key.startsWith("abs:");
    }

    /**
     * Los límites, resueltos contra {@code now}.
     *
     * @param now segundos de época
     * @return {@code {desde, hasta}}
     */
    public long[] bounds(long now) {
        long[] abs = parseAbs(key);
        if (abs != null) {
            return abs;
        }
        long span = QUICK.getOrDefault(key, 3_600L);
        return new long[] {now - span, now};
    }

    /**
     * La etiqueta para el botón.
     *
     * @return el texto
     */
    public String label() {
        String quick = LABEL.get(key);
        if (quick != null) {
            return quick;
        }
        long[] abs = parseAbs(key);
        if (abs == null) {
            return key;
        }
        return full(abs[0]) + " → " + full(abs[1]);
    }

    private static long[] parseAbs(String key) {
        if (key == null || !key.startsWith("abs:")) {
            return null;
        }
        String[] parts = key.split(":");
        if (parts.length != 3) {
            return null;
        }
        try {
            long a = Long.parseLong(parts[1]);
            long b = Long.parseLong(parts[2]);
            return new long[] {Math.min(a, b), Math.max(a, b)};
        } catch (NumberFormatException e) {
            return null;
        }
    }

    // ---- formato de fechas --------------------------------------------------

    private static LocalDateTime local(long seconds) {
        return LocalDateTime.ofInstant(Instant.ofEpochSecond(seconds), ZoneId.systemDefault());
    }

    /**
     * Fecha y hora completas, en la zona local.
     *
     * @param seconds segundos de época
     * @return {@code yyyy-MM-dd HH:mm:ss}
     */
    public static String full(long seconds) {
        return FULL.format(local(seconds));
    }

    /**
     * Solo la hora.
     *
     * @param seconds segundos de época
     * @return {@code HH:mm:ss}
     */
    public static String clock(long seconds) {
        return CLOCK.format(local(seconds));
    }

    /**
     * Etiqueta corta para un eje: hora si la ventana cabe en un día, día y hora si no.
     *
     * @param seconds segundos de época
     * @param spanSeconds ancho de la ventana
     * @return la etiqueta
     */
    public static String axis(long seconds, long spanSeconds) {
        return spanSeconds > 86_400 ? DAY_SHORT.format(local(seconds)) : SHORT.format(local(seconds));
    }

    /**
     * Antigüedad legible.
     *
     * @param seconds segundos de época del suceso
     * @param now segundos de época actuales
     * @return {@code hace 5 s}, {@code hace 3 min}, {@code hace 2 h}, {@code hace 4 d}
     */
    public static String age(long seconds, long now) {
        long diff = Math.max(0, now - seconds);
        if (diff < 60) {
            return "hace " + diff + " s";
        }
        if (diff < 3_600) {
            return "hace " + (diff / 60) + " min";
        }
        if (diff < 86_400) {
            return "hace " + (diff / 3_600) + " h";
        }
        return "hace " + (diff / 86_400) + " d";
    }

    /**
     * Duración legible.
     *
     * @param seconds segundos
     * @return {@code 30 s}, {@code 5 min}, {@code 1,5 h}, {@code 2 d}
     */
    public static String duration(long seconds) {
        if (seconds < 60) {
            return seconds + " s";
        }
        if (seconds < 3_600) {
            return (seconds / 60) + " min";
        }
        if (seconds < 86_400) {
            double hours = seconds / 3_600.0;
            return hours == Math.rint(hours) ? ((long) hours) + " h" : Format.oneDecimal(hours) + " h";
        }
        return (seconds / 86_400) + " d";
    }
}
