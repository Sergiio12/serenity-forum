package com.serenity.audit.desktop;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.awt.Image;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.io.InputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.file.Files;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;

/**
 * El icono viaja dentro del JAR (lo usan la ventana y el diálogo) y, aparte, como {@code .ico}
 * para el instalador de Windows. Si alguien regenera uno y olvida el otro, o el {@code .ico}
 * pierde tamaños, el instalador saldría con un icono roto y nadie lo vería hasta Windows.
 */
class AppIconTest {

    @Test
    void iconTravelsInsideTheClasspathAt256Pixels() {
        Image icon = Theme.appIcon();
        assertNotNull(icon, "falta com/serenity/audit/desktop/icon.png en el classpath");
        assertTrue(icon instanceof BufferedImage);
        assertEquals(256, icon.getWidth(null));
        assertEquals(256, icon.getHeight(null));
        assertEquals(BufferedImage.TYPE_4BYTE_ABGR, ((BufferedImage) icon).getType(), "con canal alfa");
    }

    @Test
    void classpathIconIsTheSameFileAsThePackagingOne() throws IOException {
        Path packaging = Path.of("packaging", "icon.png");
        assertTrue(Files.exists(packaging), "falta desktop/packaging/icon.png");
        try (InputStream in = Theme.class.getResourceAsStream("icon.png")) {
            assertNotNull(in);
            assertTrue(java.util.Arrays.equals(Files.readAllBytes(packaging), in.readAllBytes()),
                "packaging/icon.png y el recurso del classpath divergen: regenera con IconMaker");
        }
    }

    @Test
    void windowsIcoCarriesSevenPngEntriesUpTo256() throws IOException {
        byte[] ico = Files.readAllBytes(Path.of("packaging", "icon.ico"));
        ByteBuffer header = ByteBuffer.wrap(ico).order(ByteOrder.LITTLE_ENDIAN);
        assertEquals(0, header.getShort(0), "reservado");
        assertEquals(1, header.getShort(2), "tipo 1 = icono");
        int count = header.getShort(4);
        assertEquals(7, count);
        int[] expected = {16, 24, 32, 48, 64, 128, 256};
        int end = 0;
        for (int i = 0; i < count; i++) {
            int entry = 6 + 16 * i;
            int width = Byte.toUnsignedInt(ico[entry]);
            assertEquals(expected[i] == 256 ? 0 : expected[i], width, "anchura de la entrada " + i);
            assertEquals(32, header.getShort(entry + 6), "bits por píxel");
            int size = header.getInt(entry + 8);
            int offset = header.getInt(entry + 12);
            assertTrue(offset >= 6 + 16 * count && offset + size <= ico.length, "entrada dentro del fichero");
            assertEquals((byte) 0x89, ico[offset], "cabecera PNG");
            assertEquals('P', ico[offset + 1]);
            assertEquals('N', ico[offset + 2]);
            assertEquals('G', ico[offset + 3]);
            end = Math.max(end, offset + size);
        }
        assertEquals(ico.length, end, "sin bytes sobrantes");
    }
}
