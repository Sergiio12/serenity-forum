package com.serenity.audit.desktop;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.awt.image.BufferedImage;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * Pinta la interfaz completa contra el servidor falso, sin pantalla, y comprueba que el resultado
 * no está vacío ni es un bloque de un solo color: que hay texto, barras de nivel y filas.
 *
 * <p>Las capturas quedan en {@code target/screenshots} para revisarlas a ojo.
 */
class HeadlessRenderTest {

    private static FakeAuditServer server;
    private static AuditClient client;
    private static Path dir;

    @BeforeAll
    static void start() throws Exception {
        System.setProperty("java.awt.headless", "true");
        Theme.install();
        server = new FakeAuditServer();
        client = new AuditClient(server.url());
        client.login(FakeAuditServer.USER, FakeAuditServer.PASSWORD);
        dir = Path.of(System.getProperty("audit.desktop.screenshots", "target/screenshots"));
    }

    @AfterAll
    static void stop() {
        server.close();
    }

    @Test
    void capturesAllScreensWithRealPaint() throws Exception {
        List<Path> files = Screenshot.capture(client, dir);
        assertEquals(4, files.size(), "explorador, consulta, relacionados y métricas");
        for (Path file : files) {
            assertTrue(Files.size(file) > 5_000, file + " demasiado pequeño para ser una pantalla pintada");
            BufferedImage image = ImageIO.read(file.toFile());
            assertNotNull(image);
            assertEquals(1400, image.getWidth());
            assertEquals(900, image.getHeight());
            assertTrue(distinctColors(image) > 60, file + " tiene muy pocos colores: no se pintó la interfaz");
        }
        BufferedImage explorer = ImageIO.read(files.get(0).toFile());
        assertTrue(hasColorNear(explorer, Theme.ERROR), "el rojo de ERROR debe aparecer en la captura");
        assertTrue(hasColorNear(explorer, Theme.WARN), "el ámbar de WARN debe aparecer en la captura");
        assertTrue(hasColorNear(explorer, Theme.ACCENT), "el acento debe aparecer (botón Buscar / píldoras)");
        BufferedImage metrics = ImageIO.read(files.get(3).toFile());
        assertTrue(hasColorNear(metrics, Theme.ACCENT), "la serie se pinta con el color de acento");
        assertFalse(server.requests.stream().noneMatch(r -> r.startsWith("GET /api/search?")),
                "la captura debe haber consultado al servicio de verdad");
        assertTrue(server.requests.stream().anyMatch(r -> r.startsWith("GET /api/metrics?name=")));
        assertTrue(server.requests.stream().anyMatch(r -> r.matches("GET /api/incidents/\\d+/related.*")));
    }

    @Test
    void explorerReflectsTheSearchResult() throws Exception {
        MainPanel[] holder = new MainPanel[1];
        Screenshot.onEdt(() -> holder[0] = new MainPanel(client, () -> { }));
        MainPanel panel = holder[0];
        panel.setSize(1400, 900);
        ExplorerPanel explorer = panel.explorer();
        Screenshot.onEdt(() -> explorer.setQueryText("level:error"));
        explorer.searchNow();
        assertEquals(3, explorer.table().getRowCount());
        assertEquals(3, explorer.lastResult().total());
        assertEquals("level:error", explorer.queryText());
        Screenshot.onEdt(() -> explorer.table().setRowSelectionInterval(1, 1));
        Model.Incident selected = explorer.detail().current();
        assertNotNull(selected);
        assertEquals(2, selected.id());
        assertEquals("WARN", selected.level());
        assertTrue(explorer.detail().jsonText().contains("\"http_status\":401"));
        assertTrue(explorer.detail().fieldComponentCount() > 10, "campos con valor pintados con sus enlaces");
        assertEquals(13, explorer.histogram().columnCount(), "una hora en barras de 5 min, ambos extremos");
        Screenshot.onEdt(() -> {
            explorer.stop();
            panel.metrics().stop();
        });
    }

    private static int distinctColors(BufferedImage image) {
        Set<Integer> colors = new HashSet<>();
        for (int y = 0; y < image.getHeight(); y += 3) {
            for (int x = 0; x < image.getWidth(); x += 3) {
                colors.add(image.getRGB(x, y) & 0xffffff);
            }
        }
        return colors.size();
    }

    private static boolean hasColorNear(BufferedImage image, java.awt.Color target) {
        for (int y = 0; y < image.getHeight(); y += 2) {
            for (int x = 0; x < image.getWidth(); x += 2) {
                int rgb = image.getRGB(x, y);
                int dr = ((rgb >> 16) & 0xff) - target.getRed();
                int dg = ((rgb >> 8) & 0xff) - target.getGreen();
                int db = (rgb & 0xff) - target.getBlue();
                if (dr * dr + dg * dg + db * db < 30 * 30) {
                    return true;
                }
            }
        }
        return false;
    }
}
