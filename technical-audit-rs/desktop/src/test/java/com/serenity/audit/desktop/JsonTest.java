package com.serenity.audit.desktop;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class JsonTest {

    @Test
    void parsesTheShapesTheServiceEmits() {
        Object value = Json.parse("{\"total\":3,\"query\":\"level:error\",\"items\":[{\"id\":1,\"resolved\":false,"
                + "\"value\":40.7,\"detail\":null}],\"nested\":{\"a\":[1,2]}}");
        Map<String, Object> root = Json.obj(value);
        assertEquals(3, Json.num(root, "total", 0));
        assertEquals("level:error", Json.str(root, "query"));
        List<Object> items = Json.list(root.get("items"));
        assertEquals(1, items.size());
        Map<String, Object> first = Json.obj(items.get(0));
        assertEquals(1, Json.num(first, "id", 0));
        assertFalse(Json.bool(first, "resolved"));
        assertEquals(40.7, Json.real(first, "value", 0), 1e-9);
        assertNull(Json.str(first, "detail"));
        assertNull(Json.optNum(first, "http_status"));
        assertEquals(List.of(1L, 2L), Json.list(Json.obj(root.get("nested")).get("a")));
    }

    @Test
    void decodesEscapesAndUnicode() {
        Map<String, Object> root = Json.obj(Json.parse("{\"m\":\"l\\u00ednea\\n\\\"citada\\\" \\\\ fin\"}"));
        assertEquals("línea\n\"citada\" \\ fin", Json.str(root, "m"));
    }

    @Test
    void rejectsBrokenDocumentsWithAMessage() {
        IllegalArgumentException trailing = assertThrows(IllegalArgumentException.class,
                () -> Json.parse("{} x"));
        assertTrue(trailing.getMessage().contains("sobrante"), trailing.getMessage());
        assertThrows(IllegalArgumentException.class, () -> Json.parse("{\"a\":}"));
        assertThrows(IllegalArgumentException.class, () -> Json.parse("[1,2"));
        assertThrows(IllegalArgumentException.class, () -> Json.parse("\"sin cerrar"));
    }

    @Test
    void writesRoundTrippableJson() {
        Map<String, Object> map = new LinkedHashMap<>();
        map.put("name", "Errores \"5xx\"");
        map.put("count", 12L);
        map.put("ratio", 0.5);
        map.put("ok", true);
        map.put("none", null);
        map.put("list", List.of("a", 1L));
        String text = Json.write(map);
        assertEquals("{\"name\":\"Errores \\\"5xx\\\"\",\"count\":12,\"ratio\":0.5,\"ok\":true,\"none\":null,"
                + "\"list\":[\"a\",1]}", text);
        assertEquals(map.get("name"), Json.str(Json.obj(Json.parse(text)), "name"));
    }

    @Test
    void tolerantAccessorsNeverThrow() {
        Map<String, Object> empty = Json.obj("no soy un mapa");
        assertTrue(empty.isEmpty());
        assertTrue(Json.list(null).isEmpty());
        assertEquals(7, Json.num(empty, "x", 7));
        assertFalse(Json.bool(empty, "x"));
    }
}
