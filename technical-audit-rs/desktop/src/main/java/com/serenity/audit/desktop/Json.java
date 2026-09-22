package com.serenity.audit.desktop;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Análisis y emisión de JSON sin dependencias.
 *
 * <p>Los objetos se leen como {@code Map<String, Object>} con orden de inserción, las listas como
 * {@code List<Object>}, los números como {@link Long} si son enteros y caben, o {@link Double} en
 * otro caso; los textos como {@link String}, los booleanos como {@link Boolean} y {@code null} como
 * {@code null}. Es lo justo para hablar con el servicio de auditoría, que emite JSON plano.
 */
public final class Json {

    private final String text;
    private int pos;

    private Json(String text) {
        this.text = text;
    }

    /**
     * Analiza un documento completo.
     *
     * @param text el texto JSON
     * @return el valor raíz
     * @throws IllegalArgumentException si el texto no es JSON válido
     */
    public static Object parse(String text) {
        Json parser = new Json(text);
        parser.skipSpaces();
        Object value = parser.value();
        parser.skipSpaces();
        if (parser.pos != text.length()) {
            throw parser.error("texto sobrante tras el valor");
        }
        return value;
    }

    /**
     * El valor como objeto, o un mapa vacío si no lo es.
     *
     * @param value cualquier valor leído
     * @return el mapa
     */
    @SuppressWarnings("unchecked")
    public static Map<String, Object> obj(Object value) {
        return value instanceof Map<?, ?> map ? (Map<String, Object>) map : Map.of();
    }

    /**
     * El valor como lista, o una lista vacía si no lo es.
     *
     * @param value cualquier valor leído
     * @return la lista
     */
    @SuppressWarnings("unchecked")
    public static List<Object> list(Object value) {
        return value instanceof List<?> list ? (List<Object>) list : List.of();
    }

    /**
     * Un campo de texto, o {@code null} si falta o no es texto.
     *
     * @param map el objeto
     * @param key la clave
     * @return el texto
     */
    public static String str(Map<String, Object> map, String key) {
        return map.get(key) instanceof String s ? s : null;
    }

    /**
     * Un campo entero, o el valor por defecto si falta o no es numérico.
     *
     * @param map el objeto
     * @param key la clave
     * @param fallback valor si falta
     * @return el entero
     */
    public static long num(Map<String, Object> map, String key, long fallback) {
        return map.get(key) instanceof Number n ? n.longValue() : fallback;
    }

    /**
     * Un campo real, o el valor por defecto si falta o no es numérico.
     *
     * @param map el objeto
     * @param key la clave
     * @param fallback valor si falta
     * @return el real
     */
    public static double real(Map<String, Object> map, String key, double fallback) {
        return map.get(key) instanceof Number n ? n.doubleValue() : fallback;
    }

    /**
     * Un campo entero opcional.
     *
     * @param map el objeto
     * @param key la clave
     * @return el entero o {@code null}
     */
    public static Long optNum(Map<String, Object> map, String key) {
        return map.get(key) instanceof Number n ? n.longValue() : null;
    }

    /**
     * Un campo booleano.
     *
     * @param map el objeto
     * @param key la clave
     * @return el valor, {@code false} si falta
     */
    public static boolean bool(Map<String, Object> map, String key) {
        return map.get(key) instanceof Boolean b && b;
    }

    /**
     * Serializa un valor de los tipos que {@link #parse} produce.
     *
     * @param value mapa, lista, texto, número, booleano o {@code null}
     * @return el texto JSON
     */
    public static String write(Object value) {
        StringBuilder out = new StringBuilder();
        write(out, value);
        return out.toString();
    }

    private static void write(StringBuilder out, Object value) {
        if (value == null) {
            out.append("null");
        } else if (value instanceof String s) {
            writeString(out, s);
        } else if (value instanceof Boolean || value instanceof Long || value instanceof Integer) {
            out.append(value);
        } else if (value instanceof Number n) {
            double d = n.doubleValue();
            out.append(d == Math.rint(d) && Math.abs(d) < 1e15 ? Long.toString((long) d) : Double.toString(d));
        } else if (value instanceof Map<?, ?> map) {
            writeMap(out, map);
        } else if (value instanceof List<?> list) {
            out.append('[');
            for (int i = 0; i < list.size(); i++) {
                if (i > 0) {
                    out.append(',');
                }
                write(out, list.get(i));
            }
            out.append(']');
        } else {
            writeString(out, value.toString());
        }
    }

    private static void writeMap(StringBuilder out, Map<?, ?> map) {
        out.append('{');
        boolean first = true;
        for (Map.Entry<?, ?> entry : map.entrySet()) {
            if (!first) {
                out.append(',');
            }
            first = false;
            writeString(out, String.valueOf(entry.getKey()));
            out.append(':');
            write(out, entry.getValue());
        }
        out.append('}');
    }

    private static void writeString(StringBuilder out, String s) {
        out.append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"' -> out.append("\\\"");
                case '\\' -> out.append("\\\\");
                case '\n' -> out.append("\\n");
                case '\r' -> out.append("\\r");
                case '\t' -> out.append("\\t");
                default -> {
                    if (c < 0x20) {
                        out.append(String.format("\\u%04x", (int) c));
                    } else {
                        out.append(c);
                    }
                }
            }
        }
        out.append('"');
    }

    // ---- análisis ---------------------------------------------------------

    private Object value() {
        if (pos >= text.length()) {
            throw error("fin inesperado");
        }
        char c = text.charAt(pos);
        return switch (c) {
            case '{' -> object();
            case '[' -> array();
            case '"' -> string();
            case 't' -> literal("true", Boolean.TRUE);
            case 'f' -> literal("false", Boolean.FALSE);
            case 'n' -> literal("null", null);
            default -> {
                if (c == '-' || (c >= '0' && c <= '9')) {
                    yield number();
                }
                throw error("carácter inesperado «" + c + "»");
            }
        };
    }

    private Map<String, Object> object() {
        Map<String, Object> map = new LinkedHashMap<>();
        pos++;
        skipSpaces();
        if (peek() == '}') {
            pos++;
            return map;
        }
        while (true) {
            skipSpaces();
            if (peek() != '"') {
                throw error("se esperaba una clave");
            }
            String key = string();
            skipSpaces();
            expect(':');
            skipSpaces();
            map.put(key, value());
            skipSpaces();
            char c = peek();
            pos++;
            if (c == '}') {
                return map;
            }
            if (c != ',') {
                throw error("se esperaba «,» o «}»");
            }
        }
    }

    private List<Object> array() {
        List<Object> list = new ArrayList<>();
        pos++;
        skipSpaces();
        if (peek() == ']') {
            pos++;
            return list;
        }
        while (true) {
            skipSpaces();
            list.add(value());
            skipSpaces();
            char c = peek();
            pos++;
            if (c == ']') {
                return list;
            }
            if (c != ',') {
                throw error("se esperaba «,» o «]»");
            }
        }
    }

    private String string() {
        pos++;
        StringBuilder out = new StringBuilder();
        while (true) {
            if (pos >= text.length()) {
                throw error("texto sin cerrar");
            }
            char c = text.charAt(pos++);
            if (c == '"') {
                return out.toString();
            }
            if (c != '\\') {
                out.append(c);
                continue;
            }
            if (pos >= text.length()) {
                throw error("escape sin terminar");
            }
            char e = text.charAt(pos++);
            switch (e) {
                case '"', '\\', '/' -> out.append(e);
                case 'n' -> out.append('\n');
                case 'r' -> out.append('\r');
                case 't' -> out.append('\t');
                case 'b' -> out.append('\b');
                case 'f' -> out.append('\f');
                case 'u' -> {
                    if (pos + 4 > text.length()) {
                        throw error("escape \\u incompleto");
                    }
                    out.append((char) Integer.parseInt(text.substring(pos, pos + 4), 16));
                    pos += 4;
                }
                default -> throw error("escape desconocido \\" + e);
            }
        }
    }

    private Number number() {
        int start = pos;
        boolean integral = true;
        while (pos < text.length()) {
            char c = text.charAt(pos);
            if (c == '.' || c == 'e' || c == 'E') {
                integral = false;
            } else if (!(c == '-' || c == '+' || (c >= '0' && c <= '9'))) {
                break;
            }
            pos++;
        }
        String raw = text.substring(start, pos);
        try {
            if (integral) {
                return Long.parseLong(raw);
            }
            return Double.parseDouble(raw);
        } catch (NumberFormatException e) {
            try {
                return Double.parseDouble(raw);
            } catch (NumberFormatException again) {
                throw error("número mal formado «" + raw + "»");
            }
        }
    }

    private Object literal(String word, Object value) {
        if (!text.startsWith(word, pos)) {
            throw error("se esperaba " + word);
        }
        pos += word.length();
        return value;
    }

    private char peek() {
        return pos < text.length() ? text.charAt(pos) : '\0';
    }

    private void expect(char c) {
        if (peek() != c) {
            throw error("se esperaba «" + c + "»");
        }
        pos++;
    }

    private void skipSpaces() {
        while (pos < text.length() && Character.isWhitespace(text.charAt(pos))) {
            pos++;
        }
    }

    private IllegalArgumentException error(String what) {
        return new IllegalArgumentException("JSON no válido: " + what + " (posición " + pos + ")");
    }
}
