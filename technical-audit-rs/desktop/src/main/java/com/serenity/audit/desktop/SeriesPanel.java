package com.serenity.audit.desktop;

import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.Dimension;
import java.awt.FontMetrics;
import java.awt.Graphics;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.Path2D;
import java.util.ArrayList;
import java.util.List;
import javax.swing.JPanel;

/**
 * Gráfica de líneas para la serie de una métrica.
 *
 * <p>Área bajo la curva, mínimo y máximo anotados y eje de tiempo. Sin bibliotecas.
 */
public final class SeriesPanel extends JPanel {

    private static final long serialVersionUID = 1L;
    private static final int PAD_LEFT = 56;
    private static final int PAD_RIGHT = 12;
    private static final int PAD_TOP = 24;
    private static final int PAD_BOTTOM = 22;

    private String title = "";
    private String unit = "1";
    private long from;
    private long to;
    private final transient List<Model.Point> points = new ArrayList<>();

    /** Crea la gráfica vacía. */
    public SeriesPanel() {
        setOpaque(true);
        setBackground(Theme.BG2);
        setPreferredSize(new Dimension(600, 220));
    }

    /**
     * Carga una serie.
     *
     * @param name nombre de la métrica
     * @param metricUnit unidad
     * @param windowFrom principio de la ventana
     * @param windowTo fin
     * @param data los puntos, en cualquier orden
     */
    public void setSeries(String name, String metricUnit, long windowFrom, long windowTo, List<Model.Point> data) {
        title = name == null ? "" : name;
        unit = metricUnit == null ? "1" : metricUnit;
        from = windowFrom;
        to = windowTo;
        points.clear();
        points.addAll(data);
        points.sort((a, b) -> Long.compare(a.at(), b.at()));
        repaint();
    }

    /**
     * Cuántos puntos tiene la serie cargada.
     *
     * @return el número
     */
    public int pointCount() {
        return points.size();
    }

    @Override
    protected void paintComponent(Graphics g0) {
        super.paintComponent(g0);
        Graphics2D g = (Graphics2D) g0.create();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setRenderingHint(RenderingHints.KEY_TEXT_ANTIALIASING, RenderingHints.VALUE_TEXT_ANTIALIAS_ON);
        int plotW = getWidth() - PAD_LEFT - PAD_RIGHT;
        int plotH = getHeight() - PAD_TOP - PAD_BOTTOM;
        g.setFont(Theme.TITLE);
        g.setColor(Theme.FG2);
        g.drawString(title.isEmpty() ? "MÉTRICA" : title.toUpperCase(), PAD_LEFT, 15);
        if (plotW <= 10 || plotH <= 10) {
            g.dispose();
            return;
        }
        if (points.isEmpty()) {
            g.setColor(Theme.FG3);
            g.setFont(Theme.BASE);
            String text = title.isEmpty() ? "Elige una métrica de la lista" : "Sin muestras en la ventana";
            FontMetrics fm = g.getFontMetrics();
            g.drawString(text, PAD_LEFT + (plotW - fm.stringWidth(text)) / 2, PAD_TOP + plotH / 2);
            g.dispose();
            return;
        }
        double min = Double.MAX_VALUE;
        double max = -Double.MAX_VALUE;
        for (Model.Point p : points) {
            min = Math.min(min, p.value());
            max = Math.max(max, p.value());
        }
        double top = Format.niceCeil(max);
        double bottom = min < 0 ? -Format.niceCeil(-min) : 0;
        if (top == bottom) {
            top = bottom + 1;
        }
        paintGrid(g, plotW, plotH, bottom, top);
        paintCurve(g, plotW, plotH, bottom, top);
        paintAxis(g, plotW);
        g.dispose();
    }

    private void paintGrid(Graphics2D g, int plotW, int plotH, double bottom, double top) {
        g.setFont(Theme.SMALL);
        FontMetrics fm = g.getFontMetrics();
        float[] dash = {2f, 3f};
        for (double frac : new double[] {0, 0.25, 0.5, 0.75, 1}) {
            int y = (int) (PAD_TOP + plotH - plotH * frac);
            g.setColor(Theme.LINE);
            g.setStroke(new BasicStroke(1f, BasicStroke.CAP_BUTT, BasicStroke.JOIN_MITER, 1f, dash, 0f));
            g.drawLine(PAD_LEFT, y, PAD_LEFT + plotW, y);
            g.setColor(Theme.FG3);
            String label = Format.metricText(bottom + (top - bottom) * frac, unit);
            g.drawString(label, PAD_LEFT - 6 - fm.stringWidth(label), y + 4);
        }
        g.setStroke(new BasicStroke(1f));
    }

    private void paintCurve(Graphics2D g, int plotW, int plotH, double bottom, double top) {
        long span = Math.max(1, to - from);
        Path2D.Double line = new Path2D.Double();
        Path2D.Double area = new Path2D.Double();
        double baseY = PAD_TOP + plotH;
        boolean first = true;
        double lastX = PAD_LEFT;
        for (Model.Point p : points) {
            double x = PAD_LEFT + (p.at() - from) / (double) span * plotW;
            double y = PAD_TOP + plotH - (p.value() - bottom) / (top - bottom) * plotH;
            if (first) {
                line.moveTo(x, y);
                area.moveTo(x, baseY);
                area.lineTo(x, y);
                first = false;
            } else {
                line.lineTo(x, y);
                area.lineTo(x, y);
            }
            lastX = x;
        }
        area.lineTo(lastX, baseY);
        area.closePath();
        g.setColor(new Color(Theme.ACCENT.getRed(), Theme.ACCENT.getGreen(), Theme.ACCENT.getBlue(), 40));
        g.fill(area);
        g.setColor(Theme.ACCENT);
        g.setStroke(new BasicStroke(1.8f, BasicStroke.CAP_ROUND, BasicStroke.JOIN_ROUND));
        g.draw(line);
        if (points.size() == 1) {
            Model.Point p = points.get(0);
            double x = PAD_LEFT + (p.at() - from) / (double) span * plotW;
            double y = PAD_TOP + plotH - (p.value() - bottom) / (top - bottom) * plotH;
            g.fillOval((int) x - 3, (int) y - 3, 6, 6);
        }
        Model.Point last = points.get(points.size() - 1);
        g.setFont(Theme.SMALL);
        g.setColor(Theme.FG);
        String label = Format.metricText(last.value(), unit);
        FontMetrics fm = g.getFontMetrics();
        g.drawString(label, (int) Math.min(lastX + 4, PAD_LEFT + plotW - fm.stringWidth(label)),
                (int) (PAD_TOP + plotH - (last.value() - bottom) / (top - bottom) * plotH) - 4);
    }

    private void paintAxis(Graphics2D g, int plotW) {
        g.setFont(Theme.SMALL);
        g.setColor(Theme.FG3);
        FontMetrics fm = g.getFontMetrics();
        long span = Math.max(1, to - from);
        int ticks = 6;
        for (int i = 0; i <= ticks; i++) {
            long at = from + span * i / ticks;
            String label = TimeRange.axis(at, span);
            int x = PAD_LEFT + plotW * i / ticks;
            int textX = i == 0 ? x : i == ticks ? x - fm.stringWidth(label) : x - fm.stringWidth(label) / 2;
            g.drawString(label, textX, getHeight() - 6);
        }
    }
}
