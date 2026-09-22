package com.serenity.audit.desktop;

import java.awt.Component;
import java.awt.Container;
import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.atomic.AtomicReference;
import javax.imageio.ImageIO;
import javax.swing.JComponent;
import javax.swing.SwingUtilities;

/**
 * Renderizado de la interfaz a PNG sin pantalla.
 *
 * <p>Swing pinta igual en modo {@code headless}: se le da un tamaño al árbol de componentes, se
 * hace el layout a mano y se pinta con {@link JComponent#print(java.awt.Graphics)} sobre una imagen.
 * No es una ventana real —no hay gestor de ventanas ni eventos de ratón—, pero el resultado es
 * píxel a píxel lo que pintaría la ventana con ese tamaño. Sirve para comprobar visualmente la
 * interfaz en un servidor sin escritorio y para dejar capturas en la revisión.
 */
public final class Screenshot {

    private static final int WIDTH = 1400;
    private static final int HEIGHT = 900;

    private Screenshot() {
    }

    /**
     * Entra al servicio con el cliente dado, recorre las pantallas y escribe los PNG.
     *
     * @param client cliente con sesión abierta
     * @param dir directorio de salida (se crea)
     * @return las rutas escritas
     * @throws Exception si el servicio o el disco fallan
     */
    public static List<Path> capture(AuditClient client, Path dir) throws Exception {
        Files.createDirectories(dir);
        List<Path> out = new ArrayList<>();
        AtomicReference<MainPanel> ref = new AtomicReference<>();
        SwingUtilities.invokeAndWait(() -> ref.set(new MainPanel(client, () -> { })));
        MainPanel window = ref.get();
        ExplorerPanel explorer = window.explorer();
        JComponent root = window;
        root.setSize(WIDTH, HEIGHT);

        // 1. Explorador con la última hora y el primer incidente seleccionado.
        List<Model.View> views = new ArrayList<>();
        for (Object item : client.views()) {
            views.add(Model.View.from(Json.obj(item)));
        }
        onEdt(() -> {
            explorer.renderViews(views);
            explorer.setRange(TimeRange.of("24h"));
        });
        explorer.searchNow();
        onEdt(() -> {
            if (explorer.table().getRowCount() > 0) {
                explorer.table().setRowSelectionInterval(0, 0);
            }
            window.setStatus(Format.count(explorer.lastResult().total()) + " incidentes · últimas 24 horas");
        });
        out.add(paint(root, dir.resolve("01-explorador.png")));

        // 2. Con una consulta con cláusulas y el detalle en la pestaña JSON.
        onEdt(() -> explorer.setQueryText("level:error,warn status:>=400"));
        explorer.searchNow();
        onEdt(() -> {
            if (explorer.table().getRowCount() > 0) {
                explorer.table().setRowSelectionInterval(0, 0);
            }
            explorer.detail().selectTab(1);
        });
        out.add(paint(root, dir.resolve("02-consulta.png")));

        // 3. Relacionados del incidente seleccionado (carga síncrona para la captura).
        Model.Incident selected = explorer.table().selected();
        if (selected != null) {
            java.util.Map<String, Object> related = client.related(selected.id(), 300);
            onEdt(() -> {
                explorer.detail().selectTab(2);
                explorer.detail().showRelated(related);
            });
            out.add(paint(root, dir.resolve("03-relacionados.png")));
        }

        // 4. Métricas.
        List<Model.MetricLatest> latest = new ArrayList<>();
        for (Object item : client.metricsLatest()) {
            latest.add(Model.MetricLatest.from(Json.obj(item)));
        }
        onEdt(() -> {
            window.showTab(1);
            window.metrics().render(latest);
        });
        window.metrics().loadSeriesNow();
        out.add(paint(root, dir.resolve("04-metricas.png")));
        onEdt(() -> {
            window.explorer().stop();
            window.metrics().stop();
        });
        return out;
    }

    /**
     * Pinta un componente a un PNG del tamaño de captura.
     *
     * @param root el componente raíz
     * @param file destino
     * @return el mismo destino
     * @throws Exception si falla el pintado o la escritura
     */
    public static Path paint(JComponent root, Path file) throws Exception {
        BufferedImage image = new BufferedImage(WIDTH, HEIGHT, BufferedImage.TYPE_INT_RGB);
        onEdt(() -> {
            root.setSize(WIDTH, HEIGHT);
            layout(root);
            Graphics2D g = image.createGraphics();
            try {
                g.setColor(Theme.BG);
                g.fillRect(0, 0, WIDTH, HEIGHT);
                root.print(g);
            } finally {
                g.dispose();
            }
        });
        Files.createDirectories(file.toAbsolutePath().getParent());
        if (!ImageIO.write(image, "png", file.toFile())) {
            throw new IOException("no hay escritor PNG");
        }
        return file;
    }

    /**
     * Hace el layout de todo el árbol, dos veces: los {@code JSplitPane} y los scroll necesitan una
     * pasada para conocer su tamaño y otra para repartirlo.
     *
     * @param root la raíz
     */
    public static void layout(Component root) {
        // Sin peer nada llega a estar «válido», así que `invalidate()` no se propaga y los gestores
        // que cachean (BoxLayout) se quedarían con la primera medida: se invalida todo a mano.
        invalidateTree(root);
        for (int pass = 0; pass < 2; pass++) {
            layoutTree(root);
        }
    }

    private static void invalidateTree(Component component) {
        component.invalidate();
        if (component instanceof Container container) {
            for (Component child : container.getComponents()) {
                invalidateTree(child);
            }
        }
    }

    private static void layoutTree(Component component) {
        component.doLayout();
        if (component instanceof Container container) {
            for (Component child : container.getComponents()) {
                layoutTree(child);
            }
        }
    }

    /**
     * Ejecuta en el hilo de Swing y espera.
     *
     * @param work la tarea
     * @throws Exception si la tarea lanza
     */
    public static void onEdt(Runnable work) throws Exception {
        if (SwingUtilities.isEventDispatchThread()) {
            work.run();
        } else {
            SwingUtilities.invokeAndWait(work);
        }
    }
}
