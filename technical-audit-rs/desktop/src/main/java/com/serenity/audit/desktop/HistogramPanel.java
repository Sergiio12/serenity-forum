package com.serenity.audit.desktop;

import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Dimension;
import java.awt.FontMetrics;
import java.awt.Graphics;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.event.MouseAdapter;
import java.awt.event.MouseEvent;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.LongConsumer;
import javax.swing.JPanel;

/**
 * Histograma de incidentes por intervalo, apilado por nivel.
 *
 * <p>Pintado a mano con Java2D: sin biblioteca de gráficas. Un clic en una barra llama a
 * {@link #onBarClick(LongConsumer)} con el segundo en que empieza, para que la ventana haga zoom.
 * El tooltip se calcula por columna, así que también sale sobre las columnas vacías.
 */
public final class HistogramPanel extends JPanel {

    private static final long serialVersionUID = 1L;
    private static final int PAD_LEFT = 44;
    private static final int PAD_RIGHT = 10;
    private static final int PAD_TOP = 8;
    private static final int PAD_BOTTOM = 20;

    private long from;
    private long to;
    private long bucket = 1;
    private final transient List<Map<String, Long>> columns = new ArrayList<>();
    private long start;
    private int hover = -1;
    private transient LongConsumer clickHandler = ignored -> { };

    /** Crea el panel vacío. */
    public HistogramPanel() {
        setOpaque(true);
        setBackground(Theme.BG2);
        setPreferredSize(new Dimension(600, 150));
        setMinimumSize(new Dimension(200, 90));
        MouseAdapter mouse = new MouseAdapter() {
            @Override
            public void mouseMoved(MouseEvent e) {
                int column = columnAt(e.getX());
                if (column != hover) {
                    hover = column;
                    setToolTipText(tooltip(column));
                    repaint();
                }
            }

            @Override
            public void mouseExited(MouseEvent e) {
                hover = -1;
                repaint();
            }

            @Override
            public void mouseClicked(MouseEvent e) {
                int column = columnAt(e.getX());
                if (column >= 0 && bucket > 1) {
                    clickHandler.accept(start + column * bucket);
                }
            }
        };
        addMouseMotionListener(mouse);
        addMouseListener(mouse);
    }

    /**
     * Qué hacer al pulsar una barra.
     *
     * @param handler recibe el segundo en que empieza la barra
     */
    public void onBarClick(LongConsumer handler) {
        this.clickHandler = handler;
    }

    /**
     * Carga los datos de una búsqueda.
     *
     * @param result el resultado
     */
    public void setData(Model.SearchResult result) {
        from = result.from();
        to = result.to();
        bucket = Math.max(1, result.bucket());
        start = Math.floorDiv(from, bucket) * bucket;
        int n = (int) Math.max(1, Math.floorDiv(to - start, bucket) + 1);
        columns.clear();
        for (int i = 0; i < n; i++) {
            columns.add(null);
        }
        for (Model.Bucket b : result.histogram()) {
            int i = (int) Math.floorDiv(b.start() - start, bucket);
            if (i < 0 || i >= n) {
                continue;
            }
            Map<String, Long> column = columns.get(i);
            if (column == null) {
                column = new HashMap<>();
                columns.set(i, column);
            }
            column.merge(b.level(), b.count(), Long::sum);
        }
        hover = -1;
        setToolTipText(null);
        repaint();
    }

    /**
     * Número de columnas (barras posibles) del histograma actual.
     *
     * @return las columnas
     */
    public int columnCount() {
        return columns.size();
    }

    /**
     * Total de incidentes de una columna.
     *
     * @param column índice
     * @return la suma de niveles, cero si está vacía
     */
    public long columnTotal(int column) {
        if (column < 0 || column >= columns.size() || columns.get(column) == null) {
            return 0;
        }
        return columns.get(column).values().stream().mapToLong(Long::longValue).sum();
    }

    private int columnAt(int x) {
        int n = columns.size();
        if (n == 0) {
            return -1;
        }
        double width = (getWidth() - PAD_LEFT - PAD_RIGHT) / (double) n;
        int column = (int) Math.floor((x - PAD_LEFT) / width);
        return column >= 0 && column < n ? column : -1;
    }

    private String tooltip(int column) {
        if (column < 0) {
            return null;
        }
        long at = start + column * bucket;
        StringBuilder html = new StringBuilder("<html><b>").append(TimeRange.full(at)).append("</b> · ")
                .append(TimeRange.duration(bucket));
        Map<String, Long> data = columns.get(column);
        if (data == null || data.isEmpty()) {
            html.append("<br>sin incidentes");
        } else {
            for (String level : Theme.LEVELS) {
                Long count = data.get(level);
                if (count != null && count > 0) {
                    html.append("<br>").append(level).append(' ').append(Format.count(count));
                }
            }
        }
        return html.append("</html>").toString();
    }

    @Override
    protected void paintComponent(Graphics g0) {
        super.paintComponent(g0);
        Graphics2D g = (Graphics2D) g0.create();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
        int width = getWidth();
        int height = getHeight();
        int plotW = width - PAD_LEFT - PAD_RIGHT;
        int plotH = height - PAD_TOP - PAD_BOTTOM;
        if (plotW <= 0 || plotH <= 0) {
            g.dispose();
            return;
        }
        int n = columns.size();
        long max = 1;
        for (int i = 0; i < n; i++) {
            max = Math.max(max, columnTotal(i));
        }
        double niceMax = Format.niceCeil(max);

        paintGrid(g, plotW, plotH, niceMax);
        if (n == 0) {
            g.setColor(Theme.FG3);
            g.setFont(Theme.BASE);
            String text = "Sin datos";
            FontMetrics fm = g.getFontMetrics();
            g.drawString(text, PAD_LEFT + (plotW - fm.stringWidth(text)) / 2, PAD_TOP + plotH / 2);
            g.dispose();
            return;
        }
        paintBars(g, plotW, plotH, niceMax);
        paintAxis(g, plotW, height);
        g.dispose();
    }

    private void paintGrid(Graphics2D g, int plotW, int plotH, double niceMax) {
        g.setFont(Theme.SMALL);
        FontMetrics fm = g.getFontMetrics();
        float[] dash = {2f, 3f};
        for (double frac : new double[] {0, 0.5, 1}) {
            int y = (int) (PAD_TOP + plotH - plotH * frac);
            g.setColor(Theme.LINE);
            g.setStroke(new BasicStroke(1f, BasicStroke.CAP_BUTT, BasicStroke.JOIN_MITER, 1f, dash, 0f));
            g.drawLine(PAD_LEFT, y, PAD_LEFT + plotW, y);
            g.setColor(Theme.FG3);
            String label = Format.count(Math.round(niceMax * frac));
            g.drawString(label, PAD_LEFT - 6 - fm.stringWidth(label), y + 4);
        }
        g.setStroke(new BasicStroke(1f));
    }

    private void paintBars(Graphics2D g, int plotW, int plotH, double niceMax) {
        int n = columns.size();
        double colW = plotW / (double) n;
        double gap = colW > 6 ? Math.min(2, colW * 0.2) : 0.5;
        for (int i = 0; i < n; i++) {
            Map<String, Long> data = columns.get(i);
            double x = PAD_LEFT + i * colW;
            if (i == hover) {
                g.setColor(Theme.BG4);
                g.fillRect((int) x, PAD_TOP, (int) Math.ceil(colW), plotH);
            }
            if (data == null) {
                continue;
            }
            double y = PAD_TOP + plotH;
            for (int k = Theme.LEVELS.length - 1; k >= 0; k--) {
                String level = Theme.LEVELS[k];
                Long count = data.get(level);
                if (count == null || count == 0) {
                    continue;
                }
                double barH = count / niceMax * plotH;
                y -= barH;
                Color color = Theme.level(level);
                g.setColor(i == hover ? color.brighter() : color);
                g.fillRect((int) Math.round(x + gap / 2), (int) Math.round(y),
                        (int) Math.max(1, Math.round(colW - gap)), (int) Math.max(1, Math.round(barH)));
            }
        }
    }

    private void paintAxis(Graphics2D g, int plotW, int height) {
        int n = columns.size();
        g.setFont(Theme.SMALL);
        g.setColor(Theme.FG3);
        FontMetrics fm = g.getFontMetrics();
        int every = Math.max(1, Math.round(n / 6f));
        long span = to - from;
        for (int i = 0; i < n; i += every) {
            String label = TimeRange.axis(start + i * bucket, span);
            int x = (int) (PAD_LEFT + i * (plotW / (double) n));
            int textX = i == 0 ? x : x - fm.stringWidth(label) / 2;
            g.drawString(label, textX, height - 6);
        }
    }
}
