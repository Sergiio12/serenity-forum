package com.serenity.audit.desktop;

import java.awt.BorderLayout;
import java.awt.Dimension;
import java.awt.GridBagConstraints;
import java.awt.GridBagLayout;
import java.awt.Insets;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import java.util.function.LongConsumer;
import javax.swing.BorderFactory;
import javax.swing.Box;
import javax.swing.BoxLayout;
import javax.swing.JButton;
import javax.swing.JLabel;
import javax.swing.JPanel;
import javax.swing.JScrollPane;
import javax.swing.JTabbedPane;
import javax.swing.JTextArea;

/**
 * El panel de detalle de un incidente: campos, JSON y relacionados.
 *
 * <p>Cada campo con valor lleva un enlace «filtrar» que añade la cláusula equivalente a la consulta
 * del explorador: pasar de «este error» a «todos los de este actor» es un clic, igual que en la
 * consola web.
 */
public final class DetailPanel extends JPanel {

    private static final long serialVersionUID = 1L;
    private static final int RELATED_RADIUS = 300;

    private final JLabel header = Widgets.label("Selecciona un incidente", Theme.BASE, Theme.FG2);
    private final JPanel fields = new JPanel(new GridBagLayout());
    private final JTextArea json = new JTextArea();
    private final JPanel related = new JPanel();
    private final JButton resolve = Widgets.primary("Resolver", e -> resolveCurrent());
    private final JButton copyJson = Widgets.button("Copiar JSON", e -> copyCurrent());
    private final JTabbedPane tabs = new JTabbedPane();
    private transient Model.Incident current;
    private transient Consumer<String> addClause = ignored -> { };
    private transient LongConsumer resolveHandler = ignored -> { };
    private transient LongConsumer openIncident = ignored -> { };
    private transient AuditClient client;

    /** Crea el panel vacío. */
    public DetailPanel() {
        super(new BorderLayout(0, 6));
        setBackground(Theme.BG2);
        setBorder(BorderFactory.createCompoundBorder(
                BorderFactory.createMatteBorder(1, 0, 0, 0, Theme.LINE), Theme.pad(10)));
        setPreferredSize(new Dimension(600, 230));

        JPanel top = new JPanel(new BorderLayout(8, 0));
        top.setOpaque(false);
        top.add(header, BorderLayout.CENTER);
        top.add(Widgets.row(6, copyJson, resolve), BorderLayout.EAST);
        add(top, BorderLayout.NORTH);

        fields.setOpaque(false);
        JScrollPane fieldsScroll = new JScrollPane(fields);
        fieldsScroll.setBorder(null);
        fieldsScroll.getViewport().setBackground(Theme.BG2);
        json.setEditable(false);
        json.setFont(Theme.MONO);
        json.setBackground(Theme.BG);
        json.setForeground(Theme.FG);
        json.setBorder(Theme.pad(8));
        json.setLineWrap(true);
        json.setWrapStyleWord(false);
        JScrollPane jsonScroll = new JScrollPane(json);
        jsonScroll.setBorder(null);
        related.setLayout(new BoxLayout(related, BoxLayout.Y_AXIS));
        related.setOpaque(false);
        JScrollPane relatedScroll = new JScrollPane(related);
        relatedScroll.setBorder(null);
        relatedScroll.getViewport().setBackground(Theme.BG2);
        tabs.setFont(Theme.SMALL);
        tabs.addTab("Campos", fieldsScroll);
        tabs.addTab("JSON", jsonScroll);
        tabs.addTab("Relacionados", relatedScroll);
        tabs.addChangeListener(e -> {
            if (tabs.getSelectedIndex() == 2) {
                loadRelated();
            }
        });
        add(tabs, BorderLayout.CENTER);
        resolve.setEnabled(false);
        copyJson.setEnabled(false);
    }

    /**
     * Enlaces con el resto de la ventana.
     *
     * @param auditClient el cliente, para «relacionados»
     * @param onAddClause recibe una cláusula para añadir a la consulta
     * @param onResolve recibe el id a resolver
     * @param onOpen recibe el id de un relacionado que se quiere ver
     */
    public void wire(AuditClient auditClient, Consumer<String> onAddClause, LongConsumer onResolve,
                     LongConsumer onOpen) {
        this.client = auditClient;
        this.addClause = onAddClause;
        this.resolveHandler = onResolve;
        this.openIncident = onOpen;
    }

    /**
     * El incidente que se muestra, o {@code null}.
     *
     * @return el incidente
     */
    public Model.Incident current() {
        return current;
    }

    /**
     * Muestra un incidente (o vacía el panel con {@code null}).
     *
     * @param incident el incidente
     */
    public void show(Model.Incident incident) {
        current = incident;
        fields.removeAll();
        related.removeAll();
        if (incident == null) {
            header.setText("Selecciona un incidente");
            json.setText("");
            resolve.setEnabled(false);
            copyJson.setEnabled(false);
            revalidate();
            repaint();
            return;
        }
        header.setText("<html><b>#" + incident.id() + "</b> · " + escape(incident.source()) + " · "
                + TimeRange.full(incident.createdAt()) + (incident.resolved() ? " · <span style='color:#34d399'>"
                + "resuelto por " + escape(incident.resolvedBy()) + "</span>" : "") + "</html>");
        resolve.setEnabled(!incident.resolved());
        resolve.setText(incident.resolved() ? "Resuelto" : "Resolver");
        copyJson.setEnabled(true);
        fillFields(incident);
        json.setText(Json.write(incident.toMap()));
        json.setCaretPosition(0);
        if (tabs.getSelectedIndex() == 2) {
            loadRelated();
        }
        revalidate();
        repaint();
    }

    private void fillFields(Model.Incident i) {
        GridBagConstraints c = new GridBagConstraints();
        c.insets = new Insets(2, 0, 2, 12);
        c.anchor = GridBagConstraints.NORTHWEST;
        c.gridy = 0;
        field(c, "Nivel", i.level(), "level:" + i.level());
        field(c, "Fuente", i.source(), "source:" + Format.quote(i.source()));
        field(c, "Mensaje", i.message(), null);
        field(c, "Detalle", i.detail(), null);
        field(c, "Actor", i.actor(), i.actor() == null ? null : "actor:" + Format.quote(i.actor()));
        field(c, "Ruta", i.path() == null ? null : (i.httpMethod() == null ? "" : i.httpMethod() + " ") + i.path(),
                i.path() == null ? null : "path:" + Format.quote(i.path()));
        field(c, "HTTP", i.httpStatus() == null ? null : String.valueOf(i.httpStatus()),
                i.httpStatus() == null ? null : "status:" + i.httpStatus());
        field(c, "Correlación", i.correlationId(),
                i.correlationId() == null ? null : "corr:" + Format.quote(i.correlationId()));
        field(c, "Host", i.host(), i.host() == null ? null : "host:" + Format.quote(i.host()));
        if (i.resolved()) {
            field(c, "Resuelto", (i.resolvedBy() == null ? "" : i.resolvedBy() + " · ")
                    + (i.resolvedAt() == null ? "" : TimeRange.full(i.resolvedAt())), null);
        }
        c.gridx = 0;
        c.weighty = 1;
        c.gridwidth = 3;
        fields.add(Box.createVerticalGlue(), c);
    }

    private void field(GridBagConstraints c, String name, String value, String clause) {
        if (value == null || value.isEmpty()) {
            return;
        }
        c.gridx = 0;
        c.weightx = 0;
        c.fill = GridBagConstraints.NONE;
        fields.add(Widgets.label(name, Theme.SMALL, Theme.FG3), c);
        c.gridx = 1;
        c.weightx = 1;
        c.fill = GridBagConstraints.HORIZONTAL;
        JTextArea text = new JTextArea(value);
        text.setEditable(false);
        text.setLineWrap(true);
        text.setWrapStyleWord(true);
        text.setOpaque(false);
        text.setBackground(Theme.BG2);
        text.setFont("Ruta".equals(name) || "Correlación".equals(name) ? Theme.MONO : Theme.BASE);
        text.setForeground(Theme.FG);
        text.setBorder(null);
        fields.add(text, c);
        c.gridx = 2;
        c.weightx = 0;
        c.fill = GridBagConstraints.NONE;
        if (clause != null) {
            fields.add(Widgets.link("filtrar", e -> addClause.accept(clause)), c);
        } else {
            fields.add(Box.createHorizontalStrut(1), c);
        }
        c.gridy++;
    }

    private void loadRelated() {
        related.removeAll();
        if (current == null || client == null) {
            related.add(Widgets.muted("Sin incidente"));
            related.revalidate();
            return;
        }
        long id = current.id();
        related.add(Widgets.muted("Cargando…"));
        related.revalidate();
        Async.run(() -> client.related(id, RELATED_RADIUS), body -> {
            if (current != null && current.id() == id) {
                showRelated(body);
            }
        }, error -> {
            related.removeAll();
            related.add(Widgets.label(error.getMessage(), Theme.SMALL, Theme.ERROR));
            related.revalidate();
        });
    }

    /**
     * Pinta la respuesta de {@code /api/incidents/{id}/related} para el incidente actual.
     *
     * @param body el cuerpo tal como llega del servicio
     */
    public void showRelated(Map<String, Object> body) {
        related.removeAll();
        long id = current == null ? -1 : current.id();
        List<Model.Incident> byCorrelation = Model.Incident.list(Json.list(body.get("by_correlation")));
        List<Model.Incident> around = Model.Incident.list(Json.list(body.get("around")));
        addRelatedSection("Misma petición (correlación)", byCorrelation, id);
        addRelatedSection("Misma fuente · ±" + TimeRange.duration(Json.num(body, "radius", RELATED_RADIUS)),
                around, id);
        related.revalidate();
        related.repaint();
    }

    private void addRelatedSection(String title, List<Model.Incident> items, long selfId) {
        JLabel head = Widgets.title(title + " · " + items.size());
        head.setBorder(BorderFactory.createEmptyBorder(6, 0, 4, 0));
        related.add(head);
        if (items.isEmpty()) {
            related.add(Widgets.muted("nada"));
            return;
        }
        for (Model.Incident item : items) {
            if (item.id() == selfId) {
                continue;
            }
            JLabel level = Widgets.levelPill(item.level());
            JLabel text = Widgets.label(TimeRange.clock(item.createdAt()) + " · " + item.source() + " · "
                    + Format.ellipsis(item.message(), 90), Theme.SMALL, Theme.FG);
            JButton open = Widgets.link("#" + item.id(), e -> openIncident.accept(item.id()));
            JPanel row = Widgets.row(6, level, text, open);
            row.setAlignmentX(LEFT_ALIGNMENT);
            related.add(row);
        }
    }

    private void resolveCurrent() {
        if (current != null && !current.resolved()) {
            resolveHandler.accept(current.id());
        }
    }

    private void copyCurrent() {
        if (current != null) {
            Widgets.copy(Json.write(current.toMap()));
        }
    }

    private static String escape(String text) {
        if (text == null) {
            return "";
        }
        return text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }

    /**
     * Cambia a la pestaña «Relacionados» (útil en pruebas y capturas).
     *
     * @param index 0 campos, 1 JSON, 2 relacionados
     */
    public void selectTab(int index) {
        tabs.setSelectedIndex(index);
    }

    /**
     * Los campos mostrados, para pruebas.
     *
     * @return número de componentes del panel de campos
     */
    public int fieldComponentCount() {
        return fields.getComponentCount();
    }

    /**
     * El texto del JSON, para pruebas.
     *
     * @return el JSON
     */
    public String jsonText() {
        return json.getText();
    }

    /**
     * Un mapa útil para pruebas: los relacionados cargados.
     *
     * @return número de componentes del panel de relacionados
     */
    public int relatedComponentCount() {
        return related.getComponentCount();
    }
}
