package com.serenity.audit.desktop;

import java.awt.Dimension;
import java.awt.event.WindowAdapter;
import java.awt.event.WindowEvent;
import javax.swing.JFrame;
import javax.swing.WindowConstants;

/**
 * La ventana principal: un marco alrededor de {@link MainPanel}.
 */
public final class MainWindow extends JFrame {

    private static final long serialVersionUID = 1L;

    private final MainPanel panel;

    /**
     * Crea la ventana para una sesión abierta.
     *
     * @param client el cliente con sesión
     */
    public MainWindow(AuditClient client) {
        super("Serenity · Auditoría técnica — " + client.base());
        panel = new MainPanel(client, this::dispose);
        setContentPane(panel);
        setIconImage(Theme.appIcon());
        setDefaultCloseOperation(WindowConstants.DISPOSE_ON_CLOSE);
        addWindowListener(new WindowAdapter() {
            @Override
            public void windowClosed(WindowEvent e) {
                panel.shutdown();
            }
        });
        setMinimumSize(new Dimension(900, 600));
        setSize(1400, 900);
        setLocationByPlatform(true);
    }

    /**
     * El contenido.
     *
     * @return el panel
     */
    public MainPanel panel() {
        return panel;
    }
}
