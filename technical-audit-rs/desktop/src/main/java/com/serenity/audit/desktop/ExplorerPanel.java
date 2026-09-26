package com.serenity.audit.desktop;

import java.awt.BorderLayout;
import java.awt.Color;
import java.awt.Dimension;
import java.awt.FlowLayout;
import java.awt.Font;
import java.awt.event.InputEvent;
import java.awt.event.MouseAdapter;
import java.awt.event.MouseEvent;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;
import javax.swing.BorderFactory;
import javax.swing.Box;
import javax.swing.BoxLayout;
import javax.swing.JButton;
import javax.swing.JComboBox;
import javax.swing.JFileChooser;
import javax.swing.JLabel;
import javax.swing.JOptionPane;
import javax.swing.JPanel;
import javax.swing.JScrollPane;
import javax.swing.JSplitPane;
import javax.swing.JTextField;
import javax.swing.JToggleButton;

/**
 * El explorador: consulta, intervalo, histograma, facetas, tabla, detalle y vistas guardadas.
 *
 * <p>Toda la lógica de búsqueda vive en el servicio; este panel construye la consulta, la envía y
 * pinta lo que vuelve. El estado propio es mínimo: texto de la consulta, intervalo, página y qué
 * incidente está seleccionado, para conservar la selección entre refrescos.
 */
public final class ExplorerPanel extends JPanel {

    private static final long serialVersionUID = 1L;
    private static final int PAGE = 100;
    private static final String FACETS = "level,source,status,host";

    private final transient AuditClient client;
    private final transient Consumer<String> status;
    private final JTextField query = new JTextField();
    private final JLabel queryError = Widgets.label(" ", Theme.SMALL, Theme.ERROR);
    private final JComboBox<String> range = new JComboBox<>(TimeRange.LABEL.values().toArray(new String[0]));
    private final JLabel rangeLabel = Widgets.muted("");
    private final JButton clearRange = Widgets.link("volver a relativo", e -> setRange(TimeRange.DEFAULT));
    private final JToggleButton live = new JToggleButton("En vivo");
    private final JPanel clauses = Widgets.row(4);
    private final JPanel levelCounts = Widgets.row(10);
    private final JLabel total = Widgets.label("—", Theme.BIG, Theme.FG);
    private final HistogramPanel histogram = new HistogramPanel();
    private final JPanel facets = new JPanel();
    private final IncidentTable table = new IncidentTable();
    private final DetailPanel detail = new DetailPanel();
    private final JLabel pageLabel = Widgets.muted("");
    private final JButton prev = Widgets.button("‹ Anterior", e -> page(-1));
    private final JButton next = Widgets.button("Siguiente ›", e -> page(1));
    private final JPanel views = new JPanel();
    private final javax.swing.Timer liveTimer;

    private transient TimeRange currentRange = TimeRange.DEFAULT;
    private long offset;
    private transient Model.SearchResult last;
    private long selectedId = -1;
    private boolean silent;

    /**
     * Crea el explorador.
     *
     * @param auditClient el cliente con sesión
     * @param onStatus recibe mensajes para la barra de estado
     */
    public ExplorerPanel(AuditClient auditClient, Consumer<String> onStatus) {
        super(new BorderLayout());
        this.client = auditClient;
        this.status = onStatus;
        setBackground(Theme.BG);
        liveTimer = new javax.swing.Timer(10_000, e -> {
            if (offset == 0 && !currentRange.isAbsolute()) {
                search(true);
            }
        });
        liveTimer.setRepeats(true);
        live.setFont(Theme.SMALL);
        live.setFocusPainted(false);
        live.setToolTipText("Repite la consulta cada 10 s (solo en intervalos relativos y primera página)");
        live.addActionListener(e -> {
            if (live.isSelected()) {
                liveTimer.start();
                search(true);
            } else {
                liveTimer.stop();
            }
        });
        add(buildTop(), BorderLayout.NORTH);
        add(buildCenter(), BorderLayout.CENTER);
        detail.wire(client, this::addClause, this::resolveOne, this::openIncident);
        table.getSelectionModel().addListSelectionListener(e -> {
            if (!e.getValueIsAdjusting() && !silent) {
                Model.Incident selected = table.selected();
                selectedId = selected == null ? -1 : selected.id();
                detail.show(selected);
            }
        });
        histogram.onBarClick(startSecond -> {
            if (last != null) {
                setRange(TimeRange.absolute(startSecond, startSecond + last.bucket()));
                search(false);
            }
        });
        setRange(TimeRange.DEFAULT);
    }

    // ---- construcción -------------------------------------------------------

    private JPanel buildTop() {
        JPanel top = new JPanel();
        top.setLayout(new BoxLayout(top, BoxLayout.Y_AXIS));
        top.setBackground(Theme.BG2);
        top.setBorder(BorderFactory.createCompoundBorder(
                BorderFactory.createMatteBorder(0, 0, 1, 0, Theme.LINE), Theme.pad(10)));

        query.setFont(Theme.MONO.deriveFont(13f));
        query.setToolTipText(syntaxHelp());
        query.addActionListener(e -> {
            offset = 0;
            search(false);
        });
        range.setFont(Theme.SMALL);
        range.setMaximumSize(new Dimension(180, 28));
        range.addActionListener(e -> {
            if (range.getSelectedIndex() >= 0 && !silent) {
                String key = new ArrayList<>(TimeRange.LABEL.keySet()).get(range.getSelectedIndex());
                currentRange = TimeRange.of(key);
                rangeLabel.setText("");
                clearRange.setVisible(false);
                offset = 0;
                search(false);
            }
        });
        JButton run = Widgets.primary("Buscar", e -> {
            offset = 0;
            search(false);
        });
        JButton help = Widgets.link("sintaxis", e -> JOptionPane.showMessageDialog(this, syntaxHelp(),
                "Lenguaje de consulta", JOptionPane.PLAIN_MESSAGE));
        JButton save = Widgets.button("Guardar vista", e -> saveView());
        JButton export = Widgets.button("Exportar CSV", e -> exportCsv());
        JButton resolveAll = Widgets.button("Resolver coincidentes", e -> resolveMatching());

        JPanel line1 = new JPanel(new BorderLayout(8, 0));
        line1.setOpaque(false);
        line1.add(query, BorderLayout.CENTER);
        line1.add(Widgets.row(6, range, run, live), BorderLayout.EAST);
        line1.setAlignmentX(LEFT_ALIGNMENT);
        JPanel line2 = new JPanel(new BorderLayout(8, 0));
        line2.setOpaque(false);
        JPanel left = Widgets.row(6, queryError, help, rangeLabel, clearRange);
        line2.add(left, BorderLayout.CENTER);
        line2.add(Widgets.row(6, save, export, resolveAll), BorderLayout.EAST);
        line2.setAlignmentX(LEFT_ALIGNMENT);
        clauses.setAlignmentX(LEFT_ALIGNMENT);
        top.add(line1);
        top.add(Box.createVerticalStrut(6));
        top.add(line2);
        top.add(Box.createVerticalStrut(4));
        top.add(clauses);
        return top;
    }

    private JSplitPane buildCenter() {
        JPanel main = new JPanel(new BorderLayout());
        main.setBackground(Theme.BG);
        JPanel chart = new JPanel(new BorderLayout(10, 0));
        chart.setBackground(Theme.BG2);
        chart.setBorder(BorderFactory.createMatteBorder(0, 0, 1, 0, Theme.LINE));
        JPanel summary = new JPanel();
        summary.setLayout(new BoxLayout(summary, BoxLayout.Y_AXIS));
        summary.setOpaque(false);
        summary.setBorder(Theme.pad(10));
        summary.add(Widgets.title("Incidentes"));
        summary.add(total);
        summary.add(Box.createVerticalStrut(6));
        levelCounts.setLayout(new BoxLayout(levelCounts, BoxLayout.Y_AXIS));
        summary.add(levelCounts);
        summary.setPreferredSize(new Dimension(150, 150));
        chart.add(summary, BorderLayout.WEST);
        chart.add(histogram, BorderLayout.CENTER);
        main.add(chart, BorderLayout.NORTH);

        JScrollPane tableScroll = new JScrollPane(table);
        tableScroll.setBorder(null);
        tableScroll.getViewport().setBackground(Theme.BG);
        JPanel tableWrap = new JPanel(new BorderLayout());
        tableWrap.setBackground(Theme.BG);
        tableWrap.add(tableScroll, BorderLayout.CENTER);
        JPanel pager = new JPanel(new FlowLayout(FlowLayout.RIGHT, 8, 4));
        pager.setBackground(Theme.BG2);
        pager.add(pageLabel);
        pager.add(prev);
        pager.add(next);
        tableWrap.add(pager, BorderLayout.SOUTH);
        JSplitPane vertical = new JSplitPane(JSplitPane.VERTICAL_SPLIT, tableWrap, detail);
        vertical.setResizeWeight(0.65);
        vertical.setBorder(null);
        vertical.setDividerSize(4);
        main.add(vertical, BorderLayout.CENTER);

        JSplitPane horizontal = new JSplitPane(JSplitPane.HORIZONTAL_SPLIT, buildSide(), main);
        horizontal.setDividerLocation(220);
        horizontal.setDividerSize(4);
        horizontal.setBorder(null);
        return horizontal;
    }

    private JScrollPane buildSide() {
        JPanel side = new JPanel();
        side.setLayout(new BoxLayout(side, BoxLayout.Y_AXIS));
        side.setBackground(Theme.BG2);
        side.setBorder(Theme.pad(10));
        JLabel viewsTitle = Widgets.title("Vistas guardadas");
        viewsTitle.setAlignmentX(LEFT_ALIGNMENT);
        side.add(viewsTitle);
        views.setLayout(new BoxLayout(views, BoxLayout.Y_AXIS));
        views.setOpaque(false);
        views.setAlignmentX(LEFT_ALIGNMENT);
        side.add(views);
        side.add(Box.createVerticalStrut(14));
        JLabel facetsTitle = Widgets.title("Facetas");
        facetsTitle.setAlignmentX(LEFT_ALIGNMENT);
        side.add(facetsTitle);
        JLabel hint = Widgets.label("clic filtra · Alt+clic excluye", Theme.SMALL, Theme.FG3);
        hint.setAlignmentX(LEFT_ALIGNMENT);
        side.add(hint);
        facets.setLayout(new BoxLayout(facets, BoxLayout.Y_AXIS));
        facets.setOpaque(false);
        facets.setAlignmentX(LEFT_ALIGNMENT);
        side.add(facets);
        side.add(Box.createVerticalGlue());
        JScrollPane scroll = new JScrollPane(side);
        scroll.setBorder(BorderFactory.createMatteBorder(0, 0, 0, 1, Theme.LINE));
        scroll.getViewport().setBackground(Theme.BG2);
        scroll.setMinimumSize(new Dimension(180, 100));
        return scroll;
    }

    // ---- estado --------------------------------------------------------------

    /**
     * El texto de la consulta.
     *
     * @return lo que hay en la caja
     */
    public String queryText() {
        return query.getText();
    }

    /**
     * Sustituye la consulta sin buscar.
     *
     * @param text la consulta
     */
    public void setQueryText(String text) {
        query.setText(text);
    }

    /**
     * El intervalo actual.
     *
     * @return el intervalo
     */
    public TimeRange range() {
        return currentRange;
    }

    /**
     * Cambia el intervalo sin buscar.
     *
     * @param newRange el intervalo
     */
    public void setRange(TimeRange newRange) {
        currentRange = newRange;
        silent = true;
        try {
            if (newRange.isAbsolute()) {
                range.setSelectedIndex(-1);
                rangeLabel.setText(newRange.label());
                clearRange.setVisible(true);
            } else {
                range.setSelectedIndex(new ArrayList<>(TimeRange.LABEL.keySet()).indexOf(newRange.key()));
                rangeLabel.setText("");
                clearRange.setVisible(false);
            }
        } finally {
            silent = false;
        }
        offset = 0;
    }

    /**
     * El último resultado, o {@code null}.
     *
     * @return el resultado
     */
    public Model.SearchResult lastResult() {
        return last;
    }

    /**
     * La tabla, para pruebas y capturas.
     *
     * @return la tabla
     */
    public IncidentTable table() {
        return table;
    }

    /**
     * El panel de detalle.
     *
     * @return el panel
     */
    public DetailPanel detail() {
        return detail;
    }

    /**
     * El histograma.
     *
     * @return el panel
     */
    public HistogramPanel histogram() {
        return histogram;
    }

    /** Para el cierre ordenado. */
    public void stop() {
        liveTimer.stop();
    }

    // ---- acciones -------------------------------------------------------------

    /**
     * Lanza la consulta actual.
     *
     * @param quiet si es un refresco automático (no mueve la selección ni anuncia)
     */
    public void search(boolean quiet) {
        String text = query.getText();
        long[] bounds = currentRange.bounds(System.currentTimeMillis() / 1000);
        long pageOffset = offset;
        if (!quiet) {
            status.accept("Buscando…");
        }
        Async.run(() -> client.search(text, bounds[0], bounds[1], PAGE, (int) pageOffset, FACETS),
                raw -> apply(Model.SearchResult.from(raw), quiet),
                error -> {
                    if (error instanceof AuditClient.ApiError api && api.status() == 400) {
                        queryError.setText(error.getMessage());
                    } else {
                        status.accept("Error: " + error.getMessage());
                    }
                });
    }

    /**
     * Ejecuta la consulta de forma síncrona en el hilo actual y la aplica. Solo para pruebas y
     * capturas en modo sin ventana, donde no hay bucle de eventos que espere al hilo de red.
     *
     * @throws IOException si el servicio falla
     * @throws InterruptedException si se interrumpe
     */
    public void searchNow() throws IOException, InterruptedException {
        long[] bounds = currentRange.bounds(System.currentTimeMillis() / 1000);
        apply(Model.SearchResult.from(client.search(query.getText(), bounds[0], bounds[1], PAGE, (int) offset,
                FACETS)), false);
    }

    private void apply(Model.SearchResult result, boolean quiet) {
        last = result;
        queryError.setText(" ");
        if (!result.query().isEmpty() || query.getText().isBlank()) {
            query.setText(result.query());
        }
        total.setText(Format.count(result.total()));
        levelCounts.removeAll();
        for (String level : Theme.LEVELS) {
            long count = result.byLevel().getOrDefault(level, 0L);
            JLabel label = Widgets.label(level + "  " + Format.count(count), Theme.SMALL.deriveFont(Font.BOLD),
                    count > 0 ? Theme.level(level) : Theme.FG3);
            levelCounts.add(label);
        }
        renderClauses(result.clauses());
        histogram.setData(result);
        renderFacets(result.facets());
        silent = true;
        try {
            table.rows().setRows(result.items());
            int row = table.rows().rowOf(selectedId);
            if (row >= 0) {
                table.setRowSelectionInterval(row, row);
                detail.show(table.rows().at(row));
            } else if (!quiet) {
                selectedId = -1;
                detail.show(null);
            }
        } finally {
            silent = false;
        }
        long shownFrom = result.items().isEmpty() ? 0 : result.offset() + 1;
        long shownTo = result.offset() + result.items().size();
        pageLabel.setText(Format.count(shownFrom) + "–" + Format.count(shownTo) + " de "
                + Format.count(result.total()));
        prev.setEnabled(result.offset() > 0);
        next.setEnabled(shownTo < result.total());
        if (!quiet) {
            status.accept(Format.count(result.total()) + " incidentes · " + currentRange.label() + " · barra de "
                    + TimeRange.duration(result.bucket()));
        }
        revalidate();
        repaint();
    }

    private void renderClauses(List<Model.Clause> list) {
        clauses.removeAll();
        for (Model.Clause clause : list) {
            Color color = clause.negated() ? Theme.WARN : Theme.ACCENT;
            Color dim = new Color(color.getRed(), color.getGreen(), color.getBlue(), 36);
            JLabel pill = Widgets.pill((clause.negated() ? "− " : "") + clause.label() + "  ×", dim, color);
            pill.setToolTipText("Quitar «" + clause.text() + "»");
            pill.setCursor(java.awt.Cursor.getPredefinedCursor(java.awt.Cursor.HAND_CURSOR));
            pill.addMouseListener(new MouseAdapter() {
                @Override
                public void mouseClicked(MouseEvent e) {
                    removeClause(clause.text());
                }
            });
            clauses.add(pill);
        }
        clauses.revalidate();
    }

    private void renderFacets(List<Model.Facet> list) {
        facets.removeAll();
        for (Model.Facet facet : list) {
            if (facet.values().isEmpty()) {
                continue;
            }
            JLabel name = Widgets.label(facet.field(), Theme.TITLE, Theme.FG2);
            name.setBorder(BorderFactory.createEmptyBorder(8, 0, 2, 0));
            name.setAlignmentX(LEFT_ALIGNMENT);
            facets.add(name);
            long max = facet.values().stream().mapToLong(Model.FacetValue::count).max().orElse(1);
            for (Model.FacetValue value : facet.values()) {
                facets.add(facetRow(facet.field(), value, max));
            }
        }
        facets.revalidate();
    }

    private JPanel facetRow(String field, Model.FacetValue value, long max) {
        JPanel row = new JPanel(new BorderLayout(6, 0)) {
            private static final long serialVersionUID = 1L;

            @Override
            protected void paintComponent(java.awt.Graphics g) {
                super.paintComponent(g);
                int width = (int) (getWidth() * value.count() / (double) max);
                g.setColor(Theme.ACCENT_DIM);
                g.fillRect(0, getHeight() - 3, width, 3);
            }
        };
        row.setOpaque(false);
        row.setAlignmentX(LEFT_ALIGNMENT);
        row.setMaximumSize(new Dimension(Integer.MAX_VALUE, 22));
        row.setBorder(BorderFactory.createEmptyBorder(2, 2, 2, 2));
        row.setCursor(java.awt.Cursor.getPredefinedCursor(java.awt.Cursor.HAND_CURSOR));
        JLabel text = Widgets.label(Format.ellipsis(value.value(), 26), Theme.SMALL,
                "level".equals(field) ? Theme.level(value.value()) : Theme.FG);
        JLabel count = Widgets.label(Format.count(value.count()), Theme.SMALL, Theme.FG3);
        row.add(text, BorderLayout.CENTER);
        row.add(count, BorderLayout.EAST);
        row.setToolTipText(field + ":" + value.value() + " — clic añade, Alt+clic excluye");
        row.addMouseListener(new MouseAdapter() {
            @Override
            public void mouseClicked(MouseEvent e) {
                boolean negate = (e.getModifiersEx() & InputEvent.ALT_DOWN_MASK) != 0;
                addClause((negate ? "-" : "") + field + ":" + Format.quote(value.value()));
            }
        });
        return row;
    }

    /**
     * Añade una cláusula a la consulta y busca.
     *
     * @param clause el texto de la cláusula
     */
    public void addClause(String clause) {
        String current = query.getText().trim();
        if (current.contains(clause)) {
            return;
        }
        query.setText(current.isEmpty() ? clause : current + " " + clause);
        offset = 0;
        search(false);
    }

    private void removeClause(String clauseText) {
        String current = " " + query.getText().trim() + " ";
        String updated = current.replace(" " + clauseText + " ", " ").trim().replaceAll("\\s+", " ");
        query.setText(updated);
        offset = 0;
        search(false);
    }

    private void page(int direction) {
        if (last == null) {
            return;
        }
        long candidate = offset + direction * (long) PAGE;
        if (candidate < 0 || candidate >= last.total()) {
            return;
        }
        offset = candidate;
        search(false);
    }

    private void resolveOne(long id) {
        Async.run(() -> {
            client.resolve(id);
            return id;
        }, done -> {
            status.accept("Incidente #" + done + " resuelto");
            search(true);
        }, error -> status.accept("No se pudo resolver #" + id + ": " + error.getMessage()));
    }

    private void openIncident(long id) {
        int row = table.rows().rowOf(id);
        if (row >= 0) {
            table.setRowSelectionInterval(row, row);
            table.scrollRectToVisible(table.getCellRect(row, 0, true));
            return;
        }
        query.setText("id:" + id);
        setRange(TimeRange.of("30d"));
        selectedId = id;
        search(false);
    }

    private void resolveMatching() {
        if (last == null) {
            return;
        }
        String text = query.getText();
        long[] bounds = currentRange.bounds(System.currentTimeMillis() / 1000);
        int answer = JOptionPane.showConfirmDialog(this,
                "Resolver todos los incidentes abiertos que cumplen la consulta actual\n«" + text + "» en «"
                        + currentRange.label() + "»?\nAfecta como mucho a " + Format.count(last.total()) + ".",
                "Resolver coincidentes", JOptionPane.OK_CANCEL_OPTION, JOptionPane.WARNING_MESSAGE);
        if (answer != JOptionPane.OK_OPTION) {
            return;
        }
        Async.run(() -> client.resolveMatching(text, bounds[0], bounds[1]),
                count -> {
                    status.accept(Format.count(count) + " incidentes resueltos");
                    search(false);
                },
                error -> status.accept("No se pudo resolver: " + error.getMessage()));
    }

    private void exportCsv() {
        JFileChooser chooser = new JFileChooser();
        chooser.setSelectedFile(new java.io.File("audit-rs-incidentes.csv"));
        if (chooser.showSaveDialog(this) != JFileChooser.APPROVE_OPTION) {
            return;
        }
        Path target = chooser.getSelectedFile().toPath();
        String text = query.getText();
        long[] bounds = currentRange.bounds(System.currentTimeMillis() / 1000);
        Async.run(() -> {
            String csv = client.exportCsv(text, bounds[0], bounds[1]);
            Files.writeString(target, csv, StandardCharsets.UTF_8);
            return csv.lines().count() - 1;
        }, rows -> status.accept("CSV guardado: " + target + " (" + Format.count(Math.max(0, rows)) + " filas)"),
                error -> status.accept("No se pudo exportar: " + error.getMessage()));
    }

    // ---- vistas guardadas -----------------------------------------------------

    /** Recarga la lista de vistas del servicio. */
    public void loadViews() {
        Async.run(client::views, items -> {
            List<Model.View> list = new ArrayList<>();
            for (Object item : items) {
                list.add(Model.View.from(Json.obj(item)));
            }
            renderViews(list);
        }, error -> status.accept("No se pudieron cargar las vistas: " + error.getMessage()));
    }

    /**
     * Pinta una lista de vistas (también la usan las pruebas).
     *
     * @param list las vistas
     */
    public void renderViews(List<Model.View> list) {
        views.removeAll();
        if (list.isEmpty()) {
            JLabel none = Widgets.label("Ninguna todavía", Theme.SMALL, Theme.FG3);
            none.setAlignmentX(LEFT_ALIGNMENT);
            views.add(none);
        }
        for (Model.View view : list) {
            JButton open = Widgets.link(view.name(), e -> {
                query.setText(view.query());
                setRange(TimeRange.of(view.range()));
                search(false);
            });
            open.setToolTipText((view.query().isEmpty() ? "(todo)" : view.query()) + " · "
                    + TimeRange.of(view.range()).label());
            open.setFont(Theme.BASE);
            JButton remove = Widgets.link("×", e -> deleteView(view));
            remove.setForeground(Theme.FG3);
            JPanel row = new JPanel(new BorderLayout());
            row.setOpaque(false);
            row.setAlignmentX(LEFT_ALIGNMENT);
            row.setMaximumSize(new Dimension(Integer.MAX_VALUE, 24));
            row.add(open, BorderLayout.WEST);
            row.add(remove, BorderLayout.EAST);
            views.add(row);
        }
        views.revalidate();
        views.repaint();
    }

    private void saveView() {
        String name = JOptionPane.showInputDialog(this, "Nombre de la vista:", "Guardar vista",
                JOptionPane.PLAIN_MESSAGE);
        if (name == null || name.isBlank()) {
            return;
        }
        String text = query.getText();
        String key = currentRange.key();
        Async.run(() -> {
            client.saveView(name.trim(), text, key);
            return name.trim();
        }, saved -> {
            status.accept("Vista «" + saved + "» guardada");
            loadViews();
        }, error -> status.accept("No se pudo guardar la vista: " + error.getMessage()));
    }

    private void deleteView(Model.View view) {
        int answer = JOptionPane.showConfirmDialog(this, "¿Borrar la vista «" + view.name() + "»?", "Borrar vista",
                JOptionPane.OK_CANCEL_OPTION, JOptionPane.QUESTION_MESSAGE);
        if (answer != JOptionPane.OK_OPTION) {
            return;
        }
        Async.run(() -> {
            client.deleteView(view.id());
            return view.name();
        }, removed -> {
            status.accept("Vista «" + removed + "» borrada");
            loadViews();
        }, error -> status.accept("No se pudo borrar la vista: " + error.getMessage()));
    }

    private static String syntaxHelp() {
        return """
                <html><body style='width:420px;font-family:sans-serif;font-size:11px'>
                <b>Lenguaje de consulta</b> (el mismo que la consola web)<br><br>
                <code>level:error,warn</code> · niveles, lista con comas<br>
                <code>source:api</code> · <code>host:web-*</code> · comodín <code>*</code><br>
                <code>status:5xx</code> · <code>status:&gt;=400</code> · <code>status:500..504</code><br>
                <code>path:/api/threads/*</code> · <code>method:POST</code> · <code>actor:ana</code><br>
                <code>corr:abc123</code> · <code>is:open</code> · <code>is:resolved</code> · <code>id:42</code><br>
                <code>"frase exacta"</code> en mensaje o detalle · <code>-</code> delante niega<br><br>
                Palabras sueltas buscan en mensaje y detalle. Enter busca.
                </body></html>""";
    }
}
