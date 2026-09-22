package com.serenity.audit.desktop;

import java.awt.Color;
import java.awt.Component;
import java.awt.Cursor;
import java.awt.Dimension;
import java.awt.FlowLayout;
import java.awt.Font;
import java.awt.Toolkit;
import java.awt.datatransfer.StringSelection;
import java.awt.event.ActionListener;
import javax.swing.BorderFactory;
import javax.swing.JButton;
import javax.swing.JComponent;
import javax.swing.JLabel;
import javax.swing.JPanel;
import javax.swing.JScrollPane;
import javax.swing.JTextArea;

/**
 * Fábricas de componentes con el tema aplicado, para no repetir estilos por toda la ventana.
 */
public final class Widgets {

    private Widgets() {
    }

    /**
     * Etiqueta con fuente y color.
     *
     * @param text el texto
     * @param font la fuente
     * @param color el color
     * @return la etiqueta
     */
    public static JLabel label(String text, Font font, Color color) {
        JLabel label = new JLabel(text);
        label.setFont(font);
        label.setForeground(color);
        return label;
    }

    /**
     * Título de sección en mayúsculas pequeñas.
     *
     * @param text el texto
     * @return la etiqueta
     */
    public static JLabel title(String text) {
        return label(text.toUpperCase(), Theme.TITLE, Theme.FG3);
    }

    /**
     * Texto secundario.
     *
     * @param text el texto
     * @return la etiqueta
     */
    public static JLabel muted(String text) {
        return label(text, Theme.SMALL, Theme.FG2);
    }

    /**
     * Botón compacto.
     *
     * @param text el texto
     * @param action qué hace
     * @return el botón
     */
    public static JButton button(String text, ActionListener action) {
        JButton button = new JButton(text);
        button.setFont(Theme.SMALL);
        button.setMargin(Theme.buttonInsets());
        button.setFocusPainted(false);
        button.addActionListener(action);
        return button;
    }

    /**
     * Botón de acento (acción principal).
     *
     * @param text el texto
     * @param action qué hace
     * @return el botón
     */
    public static JButton primary(String text, ActionListener action) {
        JButton button = button(text, action);
        button.setBackground(Theme.ACCENT);
        button.setForeground(Theme.BG);
        button.setFont(Theme.SMALL.deriveFont(Font.BOLD));
        return button;
    }

    /**
     * Enlace: texto plano que reacciona al clic.
     *
     * @param text el texto
     * @param action qué hace
     * @return el botón sin borde ni fondo
     */
    public static JButton link(String text, ActionListener action) {
        JButton button = new JButton(text);
        button.setFont(Theme.SMALL);
        button.setForeground(Theme.ACCENT);
        button.setContentAreaFilled(false);
        button.setBorderPainted(false);
        button.setFocusPainted(false);
        button.setOpaque(false);
        button.setMargin(new java.awt.Insets(0, 2, 0, 2));
        button.setCursor(Cursor.getPredefinedCursor(Cursor.HAND_CURSOR));
        button.addActionListener(action);
        return button;
    }

    /**
     * Píldora: etiqueta redondeada con fondo de color.
     *
     * @param text el texto
     * @param color el color de fondo
     * @param foreground el color de texto
     * @return la etiqueta
     */
    public static JLabel pill(String text, Color color, Color foreground) {
        JLabel label = new JLabel(text);
        label.setOpaque(true);
        label.setBackground(color);
        label.setForeground(foreground);
        label.setFont(Theme.SMALL.deriveFont(Font.BOLD));
        label.setBorder(BorderFactory.createEmptyBorder(2, 8, 2, 8));
        return label;
    }

    /**
     * Píldora de nivel, con el color del nivel apagado de fondo.
     *
     * @param level el nivel
     * @return la píldora
     */
    public static JLabel levelPill(String level) {
        Color color = Theme.level(level);
        Color dim = new Color(color.getRed(), color.getGreen(), color.getBlue(), 40);
        JLabel pill = pill(level == null ? "?" : level, dim, color);
        pill.setPreferredSize(new Dimension(56, 20));
        pill.setHorizontalAlignment(JLabel.CENTER);
        return pill;
    }

    /**
     * Fila horizontal con separación pequeña y sin fondo.
     *
     * @param gap píxeles entre elementos
     * @param items los componentes
     * @return el panel
     */
    public static JPanel row(int gap, Component... items) {
        JPanel panel = new JPanel(new FlowLayout(FlowLayout.LEFT, gap, 0));
        panel.setOpaque(false);
        for (Component item : items) {
            panel.add(item);
        }
        return panel;
    }

    /**
     * Área de texto de solo lectura con fuente monoespaciada, envuelta en scroll.
     *
     * @param text el contenido inicial
     * @return el scroll que la contiene; el área es su vista
     */
    public static JScrollPane mono(String text) {
        JTextArea area = new JTextArea(text);
        area.setEditable(false);
        area.setFont(Theme.MONO);
        area.setBackground(Theme.BG);
        area.setForeground(Theme.FG);
        area.setCaretColor(Theme.FG);
        area.setLineWrap(true);
        area.setWrapStyleWord(true);
        area.setBorder(Theme.pad(8));
        JScrollPane scroll = new JScrollPane(area);
        scroll.setBorder(BorderFactory.createLineBorder(Theme.LINE));
        return scroll;
    }

    /**
     * Copia texto al portapapeles del sistema, si hay uno.
     *
     * @param text el texto
     * @return {@code true} si se pudo copiar
     */
    public static boolean copy(String text) {
        try {
            Toolkit.getDefaultToolkit().getSystemClipboard().setContents(new StringSelection(text), null);
            return true;
        } catch (RuntimeException e) {
            return false;
        }
    }

    /**
     * Quita el fondo a un componente y a su borde.
     *
     * @param component el componente
     * @param <T> su tipo
     * @return el mismo componente
     */
    public static <T extends JComponent> T flat(T component) {
        component.setOpaque(false);
        component.setBorder(null);
        return component;
    }
}
