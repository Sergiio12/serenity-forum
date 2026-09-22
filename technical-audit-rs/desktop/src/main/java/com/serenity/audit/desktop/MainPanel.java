package com.serenity.audit.desktop;

import java.awt.BorderLayout;
import javax.swing.BorderFactory;
import javax.swing.JLabel;
import javax.swing.JPanel;
import javax.swing.JTabbedPane;

/**
 * El contenido de la ventana principal: explorador y métricas en pestañas, barra de estado abajo.
 *
 * <p>Es un panel y no la ventana para que exista también sin pantalla: el modo de captura y las
 * pruebas lo pintan sobre una imagen, y {@link MainWindow} lo mete en un marco cuando hay escritorio.
 */
public final class MainPanel extends JPanel {

    private static final long serialVersionUID = 1L;

    private final transient AuditClient client;
    private final transient Runnable onExit;
    private final ExplorerPanel explorer;
    private final MetricsPanel metrics;
    private final JLabel status = Widgets.label("", Theme.SMALL, Theme.FG2);
    private final JTabbedPane tabs = new JTabbedPane();

    /**
     * Crea el contenido para una sesión abierta.
     *
     * @param auditClient el cliente con sesión
     * @param onExit qué hacer al pulsar «salir»
     */
    public MainPanel(AuditClient auditClient, Runnable onExit) {
        super(new BorderLayout());
        this.client = auditClient;
        this.onExit = onExit;
        explorer = new ExplorerPanel(auditClient, this::setStatus);
        metrics = new MetricsPanel(auditClient, this::setStatus);
        tabs.setFont(Theme.SMALL);
        tabs.addTab("Explorador", explorer);
        tabs.addTab("Métricas", metrics);
        tabs.addChangeListener(e -> {
            if (tabs.getSelectedIndex() == 1) {
                metrics.load();
            }
        });
        setBackground(Theme.BG);
        add(tabs, BorderLayout.CENTER);
        add(buildStatusBar(), BorderLayout.SOUTH);
    }

    /** Detiene los temporizadores y cierra la sesión en el servicio. */
    public void shutdown() {
        explorer.stop();
        metrics.stop();
        client.logout();
    }

    private JPanel buildStatusBar() {
        JPanel bar = new JPanel(new BorderLayout(10, 0));
        bar.setBackground(Theme.BG2);
        bar.setBorder(BorderFactory.createCompoundBorder(
                BorderFactory.createMatteBorder(1, 0, 0, 0, Theme.LINE),
                BorderFactory.createEmptyBorder(4, 10, 4, 10)));
        bar.add(status, BorderLayout.CENTER);
        JLabel who = Widgets.label("● " + client.username() + " @ " + client.base().getAuthority(), Theme.SMALL,
                Theme.OK);
        who.setToolTipText("Sesión de operador");
        bar.add(Widgets.row(10, who, Widgets.link("salir", e -> onExit.run())), BorderLayout.EAST);
        return bar;
    }

    /**
     * Cambia el mensaje de la barra de estado.
     *
     * @param text el mensaje
     */
    public void setStatus(String text) {
        status.setText(text);
        status.setForeground(text.startsWith("Error") || text.startsWith("No se pudo") ? Theme.ERROR : Theme.FG2);
    }

    /**
     * El texto actual de la barra de estado.
     *
     * @return el mensaje
     */
    public String statusText() {
        return status.getText();
    }

    /**
     * El explorador.
     *
     * @return el panel
     */
    public ExplorerPanel explorer() {
        return explorer;
    }

    /**
     * La pestaña de métricas.
     *
     * @return el panel
     */
    public MetricsPanel metrics() {
        return metrics;
    }

    /**
     * Cambia de pestaña.
     *
     * @param index 0 explorador, 1 métricas
     */
    public void showTab(int index) {
        tabs.setSelectedIndex(index);
    }

    /** Primera carga: vistas guardadas y búsqueda inicial. */
    public void start() {
        explorer.loadViews();
        explorer.search(false);
        metrics.start();
    }
}
