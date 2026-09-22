import java.awt.BasicStroke;
import java.awt.Color;
import java.awt.GradientPaint;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.geom.RoundRectangle2D;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.file.Files;
import java.nio.file.Path;
import javax.imageio.ImageIO;

/**
 * Genera el icono de la aplicación de escritorio: un PNG de 256 px para la ventana y un ICO
 * multi-tamaño para el instalador de Windows. Sin herramientas externas: Java2D pinta, y el ICO se
 * escribe a mano (cabecera + directorio + entradas PNG, formato que Windows admite desde Vista).
 *
 * <p>Uso: {@code java packaging/IconMaker.java <dir-salida>} desde {@code technical-audit-rs/desktop}.
 * Los ficheros generados se versionan: este programa solo se vuelve a ejecutar si cambia el diseño.
 */
public final class IconMaker {

    private static final Color BG = new Color(0x0f172a);
    private static final Color BG_LIGHT = new Color(0x1a2540);
    private static final Color LINE = new Color(0x38bdf8);
    private static final Color ERROR = new Color(0xf87171);
    private static final Color WARN = new Color(0xfbbf24);
    private static final Color INFO = new Color(0x60a5fa);
    private static final Color DEBUG = new Color(0x7c8aa5);

    private IconMaker() {
    }

    public static void main(String[] args) throws IOException {
        Path out = Path.of(args.length > 0 ? args[0] : "packaging");
        Files.createDirectories(out);
        BufferedImage big = paint(256);
        ImageIO.write(big, "png", out.resolve("icon.png").toFile());
        int[] sizes = {16, 24, 32, 48, 64, 128, 256};
        BufferedImage[] images = new BufferedImage[sizes.length];
        for (int i = 0; i < sizes.length; i++) {
            images[i] = paint(sizes[i]);
        }
        Files.write(out.resolve("icon.ico"), ico(images));
        System.out.println("icono escrito en " + out.toAbsolutePath());
    }

    /** Pinta el icono a un tamaño: fondo redondeado y cuatro barras apiladas por nivel. */
    static BufferedImage paint(int size) {
        BufferedImage image = new BufferedImage(size, size, BufferedImage.TYPE_INT_ARGB);
        Graphics2D g = image.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);
        g.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
        double s = size;
        double radius = s * 0.22;
        RoundRectangle2D shape = new RoundRectangle2D.Double(s * 0.04, s * 0.04, s * 0.92, s * 0.92, radius, radius);
        g.setPaint(new GradientPaint(0, 0, BG_LIGHT, 0, size, BG));
        g.fill(shape);
        g.setColor(LINE);
        g.setStroke(new BasicStroke((float) Math.max(1, s * 0.025)));
        g.draw(shape);

        // Cuatro columnas de alturas distintas, apiladas: DEBUG abajo, ERROR arriba.
        double left = s * 0.20;
        double bottom = s * 0.80;
        double colW = s * 0.12;
        double gap = s * 0.04;
        double[][] stacks = {
            {0.10, 0.08, 0.06, 0.04},
            {0.14, 0.12, 0.10, 0.08},
            {0.08, 0.10, 0.06, 0.06},
            {0.20, 0.14, 0.10, 0.08},
        };
        Color[] colors = {DEBUG, INFO, WARN, ERROR};
        for (int c = 0; c < stacks.length; c++) {
            double x = left + c * (colW + gap);
            double y = bottom;
            for (int k = 0; k < colors.length; k++) {
                double h = stacks[c][k] * s;
                y -= h;
                g.setColor(colors[k]);
                g.fill(new RoundRectangle2D.Double(x, y, colW, h + (k == 0 ? 0 : 0.5), s * 0.02, s * 0.02));
            }
        }
        // Línea base tenue.
        g.setColor(new Color(LINE.getRed(), LINE.getGreen(), LINE.getBlue(), 120));
        g.setStroke(new BasicStroke((float) Math.max(1, s * 0.012)));
        g.drawLine((int) (s * 0.16), (int) bottom, (int) (s * 0.84), (int) bottom);
        g.dispose();
        return image;
    }

    /** Escribe un ICO cuyas entradas son PNG: ICONDIR + ICONDIRENTRY por imagen + datos. */
    static byte[] ico(BufferedImage[] images) throws IOException {
        byte[][] pngs = new byte[images.length][];
        for (int i = 0; i < images.length; i++) {
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            ImageIO.write(images[i], "png", buffer);
            pngs[i] = buffer.toByteArray();
        }
        int headerSize = 6 + 16 * images.length;
        int total = headerSize;
        for (byte[] png : pngs) {
            total += png.length;
        }
        ByteBuffer out = ByteBuffer.allocate(total).order(ByteOrder.LITTLE_ENDIAN);
        out.putShort((short) 0);            // reservado
        out.putShort((short) 1);            // tipo: icono
        out.putShort((short) images.length);
        int offset = headerSize;
        for (int i = 0; i < images.length; i++) {
            int size = images[i].getWidth();
            out.put((byte) (size >= 256 ? 0 : size));   // 0 significa 256
            out.put((byte) (size >= 256 ? 0 : size));
            out.put((byte) 0);              // paleta
            out.put((byte) 0);              // reservado
            out.putShort((short) 1);        // planos
            out.putShort((short) 32);       // bits por píxel
            out.putInt(pngs[i].length);
            out.putInt(offset);
            offset += pngs[i].length;
        }
        for (byte[] png : pngs) {
            out.put(png);
        }
        return out.array();
    }
}
