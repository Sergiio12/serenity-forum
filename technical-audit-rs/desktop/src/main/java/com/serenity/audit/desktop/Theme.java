package com.serenity.audit.desktop;

import java.awt.Color;
import java.awt.Font;
import java.awt.Insets;
import javax.swing.BorderFactory;
import javax.swing.JComponent;
import javax.swing.UIManager;
import javax.swing.UnsupportedLookAndFeelException;
import javax.swing.border.Border;

/**
 * Tema oscuro de la aplicación, los mismos colores que la consola web y la TUI.
 *
 * <p>Se construye sobre Nimbus, el único aspecto del JDK que respeta una paleta propia en todas las
 * plataformas: Metal ignora la mitad de las claves y los nativos no se pueden oscurecer. Los niveles
 * conservan sus colores en las tres interfaces (rojo, ámbar, azul, gris) para que quien pase de una
 * a otra no tenga que volver a aprenderlos.
 */
public final class Theme {

    /** Fondo de la ventana. */
    public static final Color BG = new Color(0x0b1120);
    /** Fondo de barras y paneles. */
    public static final Color BG2 = new Color(0x0f172a);
    /** Fondo de tarjetas. */
    public static final Color BG3 = new Color(0x131c31);
    /** Fondo de elementos resaltados. */
    public static final Color BG4 = new Color(0x1a2540);
    /** Líneas de separación. */
    public static final Color LINE = new Color(0x1f2b45);
    /** Líneas de separación más visibles. */
    public static final Color LINE2 = new Color(0x2a3856);
    /** Texto principal. */
    public static final Color FG = new Color(0xe2e8f0);
    /** Texto secundario. */
    public static final Color FG2 = new Color(0x94a3b8);
    /** Texto atenuado. */
    public static final Color FG3 = new Color(0x64748b);
    /** Acento. */
    public static final Color ACCENT = new Color(0x38bdf8);
    /** Acento apagado, para fondos. */
    public static final Color ACCENT_DIM = new Color(0x38bdf8 & 0xffffff | 0x22 << 24, true);
    /** Verde de «resuelto». */
    public static final Color OK = new Color(0x34d399);
    /** Rojo de ERROR. */
    public static final Color ERROR = new Color(0xf87171);
    /** Ámbar de WARN. */
    public static final Color WARN = new Color(0xfbbf24);
    /** Azul de INFO. */
    public static final Color INFO = new Color(0x60a5fa);
    /** Gris de DEBUG. */
    public static final Color DEBUG = new Color(0x7c8aa5);

    /** Los cuatro niveles, del más grave al menos. */
    public static final String[] LEVELS = {"ERROR", "WARN", "INFO", "DEBUG"};

    /** Fuente monoespaciada para horas, rutas y JSON. */
    public static final Font MONO = new Font(Font.MONOSPACED, Font.PLAIN, 12);
    /** Fuente base. */
    public static final Font BASE = new Font(Font.SANS_SERIF, Font.PLAIN, 13);
    /** Fuente pequeña, para etiquetas. */
    public static final Font SMALL = new Font(Font.SANS_SERIF, Font.PLAIN, 11);
    /** Fuente de títulos de sección. */
    public static final Font TITLE = new Font(Font.SANS_SERIF, Font.BOLD, 11);
    /** Fuente de cifras grandes. */
    public static final Font BIG = new Font(Font.SANS_SERIF, Font.BOLD, 20);

    private Theme() {
    }

    /**
     * El color de un nivel.
     *
     * @param level {@code ERROR}, {@code WARN}, {@code INFO} o {@code DEBUG}
     * @return su color; gris si no se reconoce
     */
    public static Color level(String level) {
        if (level == null) {
            return DEBUG;
        }
        return switch (level) {
            case "ERROR" -> ERROR;
            case "WARN" -> WARN;
            case "INFO" -> INFO;
            default -> DEBUG;
        };
    }

    /**
     * El color de un estado HTTP: rojo 5xx, ámbar 4xx, verde el resto.
     *
     * @param status el código
     * @return el color
     */
    public static Color status(long status) {
        if (status >= 500) {
            return ERROR;
        }
        if (status >= 400) {
            return WARN;
        }
        return OK;
    }

    /**
     * Instala Nimbus con la paleta oscura. Si Nimbus no está, deja el aspecto por defecto: la
     * aplicación funciona igual, solo más clara.
     */
    public static void install() {
        try {
            for (UIManager.LookAndFeelInfo info : UIManager.getInstalledLookAndFeels()) {
                if ("Nimbus".equals(info.getName())) {
                    UIManager.setLookAndFeel(info.getClassName());
                    break;
                }
            }
        } catch (ClassNotFoundException | InstantiationException | IllegalAccessException
                 | UnsupportedLookAndFeelException e) {
            return;
        }
        palette();
    }

    private static void palette() {
        UIManager.put("control", BG2);
        UIManager.put("info", BG3);
        UIManager.put("nimbusBase", BG4);
        UIManager.put("nimbusAlertYellow", WARN);
        UIManager.put("nimbusDisabledText", FG3);
        UIManager.put("nimbusFocus", ACCENT);
        UIManager.put("nimbusGreen", OK);
        UIManager.put("nimbusInfoBlue", INFO);
        UIManager.put("nimbusLightBackground", BG);
        UIManager.put("nimbusOrange", WARN);
        UIManager.put("nimbusRed", ERROR);
        UIManager.put("nimbusSelectedText", Color.WHITE);
        UIManager.put("nimbusSelectionBackground", new Color(0x1d4ed8));
        UIManager.put("nimbusBlueGrey", BG4);
        UIManager.put("nimbusBorder", LINE2);
        UIManager.put("text", FG);
        UIManager.put("textForeground", FG);
        UIManager.put("menuText", FG);
        UIManager.put("controlText", FG);
        UIManager.put("infoText", FG);
        widgets();
    }

    private static void widgets() {
        UIManager.put("Table.background", BG);
        UIManager.put("Table.alternateRowColor", BG2);
        UIManager.put("Table.foreground", FG);
        UIManager.put("Table.gridColor", LINE);
        UIManager.put("Table.showGrid", Boolean.FALSE);
        UIManager.put("TableHeader.background", BG2);
        UIManager.put("TableHeader.foreground", FG2);
        UIManager.put("TextField.background", BG);
        UIManager.put("TextArea.background", BG);
        UIManager.put("TextPane.background", BG);
        UIManager.put("ScrollPane.background", BG);
        UIManager.put("Viewport.background", BG);
        UIManager.put("Panel.background", BG2);
        UIManager.put("TabbedPane.background", BG2);
        UIManager.put("ToolTip.background", BG3);
        UIManager.put("ToolTip.foreground", FG);
        UIManager.put("List.background", BG);
        UIManager.put("ComboBox.background", BG3);
        UIManager.put("defaultFont", BASE);
        UIManager.put("Table.font", BASE);
        UIManager.put("ScrollBar.thumb", BG4);
        UIManager.put("ScrollBar.track", BG2);
    }

    /**
     * El icono de la aplicación (256 px), o {@code null} si el recurso no está en el classpath.
     *
     * @return la imagen
     */
    public static java.awt.Image appIcon() {
        java.net.URL resource = Theme.class.getResource("icon.png");
        if (resource == null) {
            return null;
        }
        try {
            return javax.imageio.ImageIO.read(resource);
        } catch (java.io.IOException e) {
            return null;
        }
    }

    /**
     * Borde de tarjeta: línea fina y margen interior.
     *
     * @return el borde
     */
    public static Border card() {
        return BorderFactory.createCompoundBorder(
                BorderFactory.createLineBorder(LINE, 1),
                BorderFactory.createEmptyBorder(8, 10, 8, 10));
    }

    /**
     * Margen interior sin línea.
     *
     * @param all píxeles por lado
     * @return el borde
     */
    public static Border pad(int all) {
        return BorderFactory.createEmptyBorder(all, all, all, all);
    }

    /**
     * Da a un componente el aspecto de tarjeta.
     *
     * @param component el componente
     * @return el mismo componente
     */
    public static <T extends JComponent> T asCard(T component) {
        component.setOpaque(true);
        component.setBackground(BG3);
        component.setBorder(card());
        return component;
    }

    /**
     * Márgenes estándar de un botón compacto.
     *
     * @return los márgenes
     */
    public static Insets buttonInsets() {
        return new Insets(4, 10, 4, 10);
    }
}
