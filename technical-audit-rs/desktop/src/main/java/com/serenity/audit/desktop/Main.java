package com.serenity.audit.desktop;

import java.awt.GraphicsEnvironment;
import java.io.IOException;
import java.nio.file.Path;
import javax.swing.SwingUtilities;

/**
 * Punto de entrada de la aplicación de escritorio.
 *
 * <pre>
 *   java -cp target/classes com.serenity.audit.desktop.Main [--url http://127.0.0.1:8790] [--user admin]
 *   java -Djava.awt.headless=true -cp target/classes com.serenity.audit.desktop.Main \
 *        --url … --user … --screenshot capturas/
 * </pre>
 *
 * <p>Sin argumentos abre el diálogo de entrada con {@code http://127.0.0.1:8790} propuesto (o el
 * valor de {@code SERENITY_AUDIT_URL}). Con {@code --screenshot} no abre ventana: entra con la
 * contraseña de {@code SERENITY_AUDIT_PASSWORD}, ejecuta las consultas y vuelca PNG de cada pantalla
 * en el directorio dado. Ese modo existe para verificar la interfaz donde no hay pantalla —CI, un
 * servidor por SSH— y es lo que usan las pruebas.
 */
public final class Main {

    private Main() {
    }

    /**
     * Arranca.
     *
     * @param args {@code --url}, {@code --user}, {@code --screenshot dir}
     * @throws Exception si el modo captura falla (la ventana informa por sí misma)
     */
    public static void main(String[] args) throws Exception {
        // Los mensajes llevan tildes; sin esto, un terminal con locale POSIX los imprime con «?».
        System.setOut(new java.io.PrintStream(System.out, true, java.nio.charset.StandardCharsets.UTF_8));
        System.setErr(new java.io.PrintStream(System.err, true, java.nio.charset.StandardCharsets.UTF_8));
        String url = env("SERENITY_AUDIT_URL", "http://127.0.0.1:8790");
        String user = env("SERENITY_AUDIT_USER", "");
        String screenshotDir = null;
        for (int i = 0; i < args.length; i++) {
            switch (args[i]) {
                case "--url" -> url = next(args, ++i, "--url");
                case "--user" -> user = next(args, ++i, "--user");
                case "--screenshot" -> screenshotDir = next(args, ++i, "--screenshot");
                case "--help", "-h" -> {
                    System.out.println(usage());
                    return;
                }
                default -> {
                    System.err.println("argumento desconocido: " + args[i] + "\n" + usage());
                    System.exit(2);
                }
            }
        }
        Theme.install();
        if (screenshotDir != null) {
            screenshots(url, user, Path.of(screenshotDir));
            return;
        }
        if (GraphicsEnvironment.isHeadless()) {
            System.err.println("No hay pantalla. Usa --screenshot <dir> para una verificación sin ventana.");
            System.exit(3);
        }
        final String startUrl = url;
        final String startUser = user;
        SwingUtilities.invokeLater(() -> {
            LoginDialog login = new LoginDialog(null, startUrl, startUser);
            login.setVisible(true);
            AuditClient client = login.result();
            if (client == null) {
                return;
            }
            MainWindow window = new MainWindow(client);
            window.setVisible(true);
            window.panel().start();
        });
    }

    private static void screenshots(String url, String user, Path dir) throws Exception {
        String password = System.getenv("SERENITY_AUDIT_PASSWORD");
        if (user.isEmpty() || password == null || password.isEmpty()) {
            throw new IOException("--screenshot necesita --user y la variable SERENITY_AUDIT_PASSWORD");
        }
        AuditClient client = new AuditClient(url);
        client.login(user, password);
        Screenshot.capture(client, dir);
        client.logout();
    }

    private static String next(String[] args, int index, String flag) {
        if (index >= args.length) {
            System.err.println(flag + " necesita un valor\n" + usage());
            System.exit(2);
        }
        return args[index];
    }

    private static String env(String name, String fallback) {
        String value = System.getenv(name);
        return value == null || value.isBlank() ? fallback : value;
    }

    private static String usage() {
        return """
                Uso: audit-desktop [--url http://equipo:8790] [--user operador] [--screenshot directorio]
                  --url         dirección del servicio audit-rs (o SERENITY_AUDIT_URL)
                  --user        operador propuesto en el diálogo (o SERENITY_AUDIT_USER)
                  --screenshot  sin ventana: entra con SERENITY_AUDIT_PASSWORD y vuelca PNG en el directorio""";
    }
}
