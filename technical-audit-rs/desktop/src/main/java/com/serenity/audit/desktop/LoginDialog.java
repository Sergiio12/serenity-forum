package com.serenity.audit.desktop;

import java.awt.BorderLayout;
import java.awt.Dimension;
import java.awt.Frame;
import java.awt.GridBagConstraints;
import java.awt.GridBagLayout;
import java.awt.Insets;
import java.util.Map;
import javax.swing.JButton;
import javax.swing.JDialog;
import javax.swing.JLabel;
import javax.swing.JPanel;
import javax.swing.JPasswordField;
import javax.swing.JTextField;

/**
 * Diálogo de entrada: dirección del servicio, operador y contraseña.
 *
 * <p>Antes de intentar la sesión comprueba {@code /health}, para que «no hay servicio en esa
 * dirección» y «contraseña incorrecta» sean mensajes distintos. El intento va en el hilo de fondo;
 * el diálogo se cierra solo si la sesión se abrió.
 */
public final class LoginDialog extends JDialog {

    private static final long serialVersionUID = 1L;

    private final JTextField url;
    private final JTextField user;
    private final JPasswordField password;
    private final JLabel status;
    private final JButton enter;
    private transient AuditClient result;

    /**
     * Crea el diálogo.
     *
     * @param owner la ventana dueña, o {@code null}
     * @param defaultUrl dirección propuesta
     * @param defaultUser operador propuesto
     */
    public LoginDialog(Frame owner, String defaultUrl, String defaultUser) {
        super(owner, "Auditoría técnica · entrar", true);
        setIconImage(Theme.appIcon());
        url = new JTextField(defaultUrl, 28);
        user = new JTextField(defaultUser, 28);
        password = new JPasswordField(28);
        status = Widgets.muted(" ");
        enter = Widgets.primary("Entrar", e -> attempt());
        getRootPane().setDefaultButton(enter);
        setContentPane(build());
        pack();
        setMinimumSize(new Dimension(420, getHeight()));
        setLocationRelativeTo(owner);
        setDefaultCloseOperation(DISPOSE_ON_CLOSE);
        (defaultUser.isEmpty() ? user : password).requestFocusInWindow();
    }

    /**
     * El cliente con sesión abierta, o {@code null} si se cerró sin entrar.
     *
     * @return el cliente
     */
    public AuditClient result() {
        return result;
    }

    private JPanel build() {
        JPanel root = new JPanel(new BorderLayout(0, 12));
        root.setBackground(Theme.BG2);
        root.setBorder(Theme.pad(20));
        JPanel head = new JPanel(new BorderLayout(0, 2));
        head.setOpaque(false);
        head.add(Widgets.label("Serenity · Auditoría técnica", Theme.BIG.deriveFont(16f), Theme.FG),
                BorderLayout.NORTH);
        head.add(Widgets.muted("Sesión de operador contra el servicio audit-rs"), BorderLayout.SOUTH);
        root.add(head, BorderLayout.NORTH);

        JPanel form = new JPanel(new GridBagLayout());
        form.setOpaque(false);
        GridBagConstraints c = new GridBagConstraints();
        c.insets = new Insets(4, 0, 4, 8);
        c.anchor = GridBagConstraints.WEST;
        c.fill = GridBagConstraints.HORIZONTAL;
        addRow(form, c, 0, "Servicio", url);
        addRow(form, c, 1, "Operador", user);
        addRow(form, c, 2, "Contraseña", password);
        root.add(form, BorderLayout.CENTER);

        JPanel foot = new JPanel(new BorderLayout(8, 0));
        foot.setOpaque(false);
        foot.add(status, BorderLayout.CENTER);
        foot.add(enter, BorderLayout.EAST);
        root.add(foot, BorderLayout.SOUTH);
        return root;
    }

    private static void addRow(JPanel form, GridBagConstraints c, int row, String text, javax.swing.JComponent field) {
        c.gridx = 0;
        c.gridy = row;
        c.weightx = 0;
        form.add(Widgets.label(text, Theme.SMALL, Theme.FG2), c);
        c.gridx = 1;
        c.weightx = 1;
        field.setFont(Theme.BASE);
        form.add(field, c);
    }

    private void attempt() {
        String address = url.getText().trim();
        String name = user.getText().trim();
        String secret = new String(password.getPassword());
        if (address.isEmpty() || name.isEmpty() || secret.isEmpty()) {
            fail("Faltan datos: dirección, operador y contraseña.");
            return;
        }
        if (!address.startsWith("http://") && !address.startsWith("https://")) {
            fail("La dirección debe empezar por http:// o https://");
            return;
        }
        setBusy(true, "Conectando…");
        AuditClient client = new AuditClient(address);
        Async.run(() -> {
            Map<String, Object> health = client.health();
            if (!"ok".equals(Json.str(health, "status"))) {
                throw new java.io.IOException("el servicio no está sano: " + Json.write(health));
            }
            client.login(name, secret);
            return client;
        }, ok -> {
            result = ok;
            dispose();
        }, error -> {
            setBusy(false, null);
            fail(error.getMessage());
            password.selectAll();
            password.requestFocusInWindow();
        });
    }

    private void setBusy(boolean busy, String text) {
        enter.setEnabled(!busy);
        url.setEnabled(!busy);
        user.setEnabled(!busy);
        password.setEnabled(!busy);
        if (text != null) {
            status.setForeground(Theme.FG2);
            status.setText(text);
        }
    }

    private void fail(String text) {
        status.setForeground(Theme.ERROR);
        status.setText(text == null ? "Error desconocido" : text);
    }
}
