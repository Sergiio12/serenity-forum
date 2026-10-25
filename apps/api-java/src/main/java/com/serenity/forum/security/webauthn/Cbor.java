package com.serenity.forum.security.webauthn;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The slice of CBOR (RFC 8949) that WebAuthn uses: unsigned and negative
 * integers, byte and text strings, arrays, maps and the three simple values.
 * Enough to read an attestation object and a COSE key, and nothing more:
 * floats, tags and indefinite lengths are rejected, because an authenticator
 * never emits them and a parser that accepts what it does not need is a
 * parser with more ways to be wrong.
 *
 * <p>Values come back as {@link Long}, {@code byte[]}, {@link String},
 * {@link List} or {@link Map} (insertion ordered, keys are Long or String).
 * Nesting is capped so a hostile body cannot recurse the stack away.
 */
final class Cbor {

    private static final int MAX_DEPTH = 8;
    private static final int MAX_ITEMS = 256;

    private final byte[] data;
    private int pos;

    private Cbor(byte[] data) {
        this.data = data;
    }

    /** Decodes one data item; trailing bytes are an error. */
    static Object decode(byte[] data) {
        Cbor cbor = new Cbor(data);
        Object value = cbor.item(0);
        if (cbor.pos != data.length) {
            throw new WebAuthnException("CBOR con bytes sobrantes");
        }
        return value;
    }

    /** Decodes the first data item and reports where it ended (COSE keys sit inside authData). */
    static Decoded decodePrefix(byte[] data, int offset) {
        Cbor cbor = new Cbor(data);
        cbor.pos = offset;
        Object value = cbor.item(0);
        return new Decoded(value, cbor.pos);
    }

    record Decoded(Object value, int end) {
    }

    private Object item(int depth) {
        if (depth > MAX_DEPTH) {
            throw new WebAuthnException("CBOR demasiado anidado");
        }
        int initial = read();
        int major = initial >> 5;
        int info = initial & 0x1f;
        return switch (major) {
            case 0 -> Long.valueOf(argument(info));
            case 1 -> Long.valueOf(-1 - argument(info));
            case 2 -> bytes(length(info));
            case 3 -> new String(bytes(length(info)), StandardCharsets.UTF_8);
            case 4 -> array(length(info), depth);
            case 5 -> map(length(info), depth);
            case 7 -> simple(info);
            default -> throw new WebAuthnException("CBOR con etiqueta o tipo no admitido");
        };
    }

    private long argument(int info) {
        if (info < 24) {
            return info;
        }
        return switch (info) {
            case 24 -> read();
            case 25 -> (read() << 8) | read();
            case 26 -> ((long) read() << 24) | (read() << 16) | (read() << 8) | read();
            case 27 -> {
                byte[] raw = bytes(8);
                BigInteger value = new BigInteger(1, raw);
                if (value.bitLength() > 63) {
                    throw new WebAuthnException("CBOR con entero fuera de rango");
                }
                yield value.longValue();
            }
            default -> throw new WebAuthnException("CBOR con longitud indefinida");
        };
    }

    private int length(int info) {
        long value = argument(info);
        if (value < 0 || value > data.length - pos) {
            throw new WebAuthnException("CBOR truncado");
        }
        return (int) value;
    }

    private List<Object> array(int size, int depth) {
        if (size > MAX_ITEMS) {
            throw new WebAuthnException("CBOR con demasiados elementos");
        }
        List<Object> items = new ArrayList<>(size);
        for (int i = 0; i < size; i++) {
            items.add(item(depth + 1));
        }
        return items;
    }

    private Map<Object, Object> map(int size, int depth) {
        if (size > MAX_ITEMS) {
            throw new WebAuthnException("CBOR con demasiados elementos");
        }
        Map<Object, Object> entries = new LinkedHashMap<>();
        for (int i = 0; i < size; i++) {
            Object key = item(depth + 1);
            if (!(key instanceof Long) && !(key instanceof String)) {
                throw new WebAuthnException("CBOR con clave de mapa no admitida");
            }
            entries.put(key, item(depth + 1));
        }
        return entries;
    }

    private Object simple(int info) {
        return switch (info) {
            case 20 -> Boolean.FALSE;
            case 21 -> Boolean.TRUE;
            case 22 -> null;
            default -> throw new WebAuthnException("CBOR con valor simple o flotante no admitido");
        };
    }

    private int read() {
        if (pos >= data.length) {
            throw new WebAuthnException("CBOR truncado");
        }
        return data[pos++] & 0xff;
    }

    private byte[] bytes(int count) {
        if (count > data.length - pos) {
            throw new WebAuthnException("CBOR truncado");
        }
        byte[] out = new byte[count];
        System.arraycopy(data, pos, out, 0, count);
        pos += count;
        return out;
    }
}
