package com.serenity.audit.desktop;

import java.awt.BorderLayout;
import java.awt.Dimension;
import java.awt.GridLayout;
import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;
import javax.swing.BorderFactory;
import javax.swing.Box;
import javax.swing.BoxLayout;
import javax.swing.JComboBox;
import javax.swing.JLabel;
import javax.swing.JPanel;
import javax.swing.JScrollPane;

/**
 * La pestaña de métricas: tarjetas con la última muestra de cada una y la serie de la elegida.
 */
public final class MetricsPanel extends JPanel {

    private static final long serialVersionUID = 1L;

    private final transient AuditClient client;
    private final transient Consumer<String> status;
    private final JPanel cards = new JPanel(new GridLayout(0, 4, 8, 8));
    private final SeriesPanel series = new SeriesPanel();
    private final JComboBox<String> range = new JComboBox<>(TimeRange.LABEL.values().toArray(new String[0]));
    private final JLabel empty = Widgets.muted("Sin métricas todavía: el emisor Java no ha enviado ninguna.");
    private final javax.swing.Timer refresh;
    private String selectedName;
    private String selectedUnit = "1";
    private boolean silent;

    /**
     * Crea la pestaña.
     *
     * @param auditClient el cliente con sesión
     * @param onStatus recibe mensajes de estado
     */
    public MetricsPanel(AuditClient auditClient, Consumer<String> onStatus) {
        super(new BorderLayout());
        this.client = auditClient;
        this.status = onStatus;
        setBackground(Theme.BG);
        cards.setOpaque(false);
        cards.setBorder(Theme.pad(10));
        JPanel top = new JPanel(new BorderLayout());
        top.setBackground(Theme.BG);
        JPanel head = new JPanel(new BorderLayout());
        head.setOpaque(false);
        head.setBorder(BorderFactory.createEmptyBorder(10, 10, 0, 10));
        head.add(Widgets.title("Última muestra de cada métrica"), BorderLayout.WEST);
        range.setFont(Theme.SMALL);
        range.setSelectedIndex(3);
        range.addActionListener(e -> {
            if (!silent) {
                loadSeries();
            }
        });
        head.add(Widgets.row(6, Widgets.muted("Serie:"), range), BorderLayout.EAST);
        top.add(head, BorderLayout.NORTH);
        top.add(cards, BorderLayout.CENTER);
        empty.setBorder(Theme.pad(10));
        empty.setVisible(false);
        top.add(empty, BorderLayout.SOUTH);
        // Las tarjetas ocupan su alto natural, no todo el hueco: en el norte de otro panel.
        JPanel column = new JPanel(new BorderLayout());
        column.setBackground(Theme.BG);
        column.add(top, BorderLayout.NORTH);
        JScrollPane scroll = new JScrollPane(column);
        scroll.setBorder(null);
        scroll.getViewport().setBackground(Theme.BG);
        JPanel bottom = new JPanel(new BorderLayout());
        bottom.setBackground(Theme.BG2);
        bottom.setBorder(BorderFactory.createMatteBorder(1, 0, 0, 0, Theme.LINE));
        bottom.add(series, BorderLayout.CENTER);
        bottom.setPreferredSize(new Dimension(600, 240));
        add(scroll, BorderLayout.CENTER);
        add(bottom, BorderLayout.SOUTH);
        refresh = new javax.swing.Timer(30_000, e -> load());
        refresh.setRepeats(true);
    }

    /** Arranca el refresco periódico y carga ahora. */
    public void start() {
        load();
        refresh.start();
    }

    /** Detiene el refresco. */
    public void stop() {
        refresh.stop();
    }

    /** Pide la última muestra de cada métrica. */
    public void load() {
        Async.run(client::metricsLatest, items -> {
            List<Model.MetricLatest> list = new ArrayList<>();
            for (Object item : items) {
                list.add(Model.MetricLatest.from(Json.obj(item)));
            }
            render(list);
        }, error -> status.accept("No se pudieron cargar las métricas: " + error.getMessage()));
    }

    /**
     * Pinta las tarjetas (también lo usan pruebas y capturas).
     *
     * @param list las muestras
     */
    public void render(List<Model.MetricLatest> list) {
        cards.removeAll();
        empty.setVisible(list.isEmpty());
        long now = System.currentTimeMillis() / 1000;
        for (Model.MetricLatest metric : list) {
            cards.add(card(metric, now));
        }
        if (selectedName == null && !list.isEmpty()) {
            select(list.get(0).name(), list.get(0).unit());
        }
        cards.revalidate();
        cards.repaint();
    }

    private JPanel card(Model.MetricLatest metric, long now) {
        JPanel card = new JPanel();
        card.setLayout(new BoxLayout(card, BoxLayout.Y_AXIS));
        Theme.asCard(card);
        boolean active = metric.name().equals(selectedName);
        card.setBorder(BorderFactory.createCompoundBorder(
                BorderFactory.createLineBorder(active ? Theme.ACCENT : Theme.LINE, 1),
                BorderFactory.createEmptyBorder(8, 10, 8, 10)));
        card.setCursor(java.awt.Cursor.getPredefinedCursor(java.awt.Cursor.HAND_CURSOR));
        JLabel name = Widgets.label(metric.name(), Theme.SMALL, Theme.FG2);
        String[] parts = Format.metric(metric.value(), metric.unit());
        JLabel value = Widgets.label(parts[0] + (parts[1].isEmpty() ? "" : " " + parts[1]), Theme.BIG, Theme.FG);
        JLabel when = Widgets.label(TimeRange.age(metric.at(), now) + (metric.host() == null ? ""
                : " · " + metric.host()), Theme.SMALL, Theme.FG3);
        for (JLabel label : new JLabel[] {name, value, when}) {
            label.setAlignmentX(LEFT_ALIGNMENT);
            card.add(label);
        }
        card.add(Box.createVerticalStrut(2));
        card.addMouseListener(new java.awt.event.MouseAdapter() {
            @Override
            public void mouseClicked(java.awt.event.MouseEvent e) {
                select(metric.name(), metric.unit());
                load();
            }
        });
        return card;
    }

    /**
     * Elige la métrica de la serie y la carga.
     *
     * @param name nombre
     * @param unit unidad
     */
    public void select(String name, String unit) {
        selectedName = name;
        selectedUnit = unit;
        loadSeries();
    }

    /**
     * La gráfica de serie, para pruebas y capturas.
     *
     * @return el panel
     */
    public SeriesPanel series() {
        return series;
    }

    private long[] window() {
        List<String> keys = new ArrayList<>(TimeRange.LABEL.keySet());
        int index = Math.max(0, range.getSelectedIndex());
        return TimeRange.of(keys.get(index)).bounds(System.currentTimeMillis() / 1000);
    }

    private void loadSeries() {
        if (selectedName == null) {
            return;
        }
        String name = selectedName;
        String unit = selectedUnit;
        long[] window = window();
        Async.run(() -> client.metricSeries(name, window[0], window[1]), points -> {
            if (!name.equals(selectedName)) {
                return;
            }
            series.setSeries(name, unit, window[0], window[1], toPoints(points));
        }, error -> status.accept("No se pudo cargar la serie: " + error.getMessage()));
    }

    /**
     * Carga la serie de forma síncrona (pruebas y capturas).
     *
     * @throws java.io.IOException si el servicio falla
     * @throws InterruptedException si se interrumpe
     */
    public void loadSeriesNow() throws java.io.IOException, InterruptedException {
        if (selectedName == null) {
            return;
        }
        long[] window = window();
        series.setSeries(selectedName, selectedUnit, window[0], window[1],
                toPoints(client.metricSeries(selectedName, window[0], window[1])));
    }

    private static List<Model.Point> toPoints(List<Object> raw) {
        List<Model.Point> out = new ArrayList<>(raw.size());
        for (Object item : raw) {
            java.util.Map<String, Object> point = Json.obj(item);
            out.add(new Model.Point(Json.num(point, "at", 0), Json.real(point, "value", 0)));
        }
        return out;
    }
}
