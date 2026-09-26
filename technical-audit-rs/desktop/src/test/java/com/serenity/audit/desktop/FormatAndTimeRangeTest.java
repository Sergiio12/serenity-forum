package com.serenity.audit.desktop;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;

import org.junit.jupiter.api.Test;

class FormatAndTimeRangeTest {

    @Test
    void quickRangesResolveAgainstNow() {
        TimeRange hour = TimeRange.of("1h");
        assertArrayEquals(new long[] {1_000_000 - 3_600, 1_000_000}, hour.bounds(1_000_000));
        assertFalse(hour.isAbsolute());
        assertEquals("Última hora", hour.label());
        assertEquals(TimeRange.DEFAULT, TimeRange.of("inventado"));
        assertEquals(TimeRange.DEFAULT, TimeRange.of(null));
    }

    @Test
    void absoluteRangesAreFixedAndOrdered() {
        TimeRange abs = TimeRange.absolute(2_000, 1_000);
        assertEquals("abs:1000:2000", abs.key());
        assertTrue(abs.isAbsolute());
        assertArrayEquals(new long[] {1_000, 2_000}, abs.bounds(99_999_999));
        assertEquals(abs, TimeRange.of("abs:1000:2000"));
        assertEquals(TimeRange.DEFAULT, TimeRange.of("abs:x:y"));
    }

    @Test
    void agesAndDurationsRead() {
        assertEquals("hace 5 s", TimeRange.age(95, 100));
        assertEquals("hace 3 min", TimeRange.age(0, 200));
        assertEquals("hace 2 h", TimeRange.age(0, 7_300));
        assertEquals("hace 4 d", TimeRange.age(0, 4 * 86_400 + 5));
        assertEquals("30 s", TimeRange.duration(30));
        assertEquals("5 min", TimeRange.duration(300));
        assertEquals("1,5 h", TimeRange.duration(5_400));
        assertEquals("2 d", TimeRange.duration(172_800));
    }

    @Test
    void countsUseSpanishThousandsSeparator() {
        assertEquals("12.345", Format.count(12_345));
        assertEquals("0", Format.count(0));
    }

    @Test
    void metricsScaleToReadableUnits() {
        assertArrayEquals(new String[] {"272", "MiB"}, Format.metric(285_212_672, "bytes"));
        assertArrayEquals(new String[] {"1,5", "KiB"}, Format.metric(1_536, "bytes"));
        assertArrayEquals(new String[] {"40,70", "ms"}, Format.metric(40.7, "ms"));
        assertArrayEquals(new String[] {"12,0", "s"}, Format.metric(12_000, "ms"));
        assertArrayEquals(new String[] {"5,9", "h"}, Format.metric(21_240, "s"));
        assertArrayEquals(new String[] {"4.067", ""}, Format.metric(4_067, "1"));
        assertEquals("4.067", Format.metricText(4_067, "1"));
    }

    @Test
    void niceCeilPicksRoundAxisTops() {
        assertEquals(5, Format.niceCeil(3));
        assertEquals(10, Format.niceCeil(7));
        assertEquals(25, Format.niceCeil(21));
        assertEquals(50, Format.niceCeil(26));
        assertEquals(100, Format.niceCeil(51));
        assertEquals(5_000, Format.niceCeil(4_067));
    }

    @Test
    void quotesQueryValuesOnlyWhenNeeded() {
        assertEquals("api", Format.quote("api"));
        assertEquals("\"dos palabras\"", Format.quote("dos palabras"));
        assertEquals("\"a,b\"", Format.quote("a,b"));
        assertEquals("\"con \\\"comillas\\\"\"", Format.quote("con \"comillas\""));
        assertEquals("\"-menos\"", Format.quote("-menos"));
        assertEquals("\"\"", Format.quote(null));
    }

    @Test
    void ellipsisFlattensAndCuts() {
        assertEquals("hola mundo", Format.ellipsis("hola\nmundo", 20));
        assertEquals("hola mun…", Format.ellipsis("hola mundo", 9));
        assertEquals("", Format.ellipsis(null, 5));
    }
}
