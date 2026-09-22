package com.serenity.audit.desktop;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Un {@code audit-rs} de mentira con el contrato de las rutas de operador, para probar el cliente
 * y pintar la interfaz sin el binario Rust.
 *
 * <p>Registra cada petición ({@code MÉTODO ruta?consulta}) con su cabecera {@code Authorization},
 * para que las pruebas afirmen qué se pidió y con qué sesión. Contesta con formas fijas, no con
 * lógica: la lógica real la prueban las 300 pruebas de la crate.
 *
 * <p>El transporte es un HTTP/1.1 mínimo sobre {@link ServerSocket} —una conexión por petición,
 * {@code Connection: close}— porque el JDK del bundle no trae {@code jdk.httpserver} y el módulo no
 * quiere dependencias ni siquiera en pruebas.
 */
final class FakeAuditServer implements AutoCloseable {

    static final String TOKEN = "tok-prueba-0123456789";
    static final String USER = "ana";
    static final String PASSWORD = "corrector-de-estilo-42";

    final List<String> requests = new CopyOnWriteArrayList<>();
    final List<String> authHeaders = new CopyOnWriteArrayList<>();
    private final ServerSocket socket;
    private final Thread acceptor;
    private final List<Map<String, Object>> views = new ArrayList<>();
    private volatile boolean resolvedFirst;

    /** Una petición leída del socket y su canal de respuesta. */
    static final class HttpExchange {
        final String method;
        final URI uri;
        final Map<String, String> headers;
        final byte[] body;
        private final OutputStream out;
        private boolean sent;

        HttpExchange(String method, URI uri, Map<String, String> headers, byte[] body, OutputStream out) {
            this.method = method;
            this.uri = uri;
            this.headers = headers;
            this.body = body;
            this.out = out;
        }

        String header(String name) {
            return headers.get(name.toLowerCase(Locale.ROOT));
        }

        void send(int status, String contentType, byte[] payload) throws IOException {
            if (sent) {
                throw new IllegalStateException("respuesta ya enviada");
            }
            sent = true;
            StringBuilder head = new StringBuilder("HTTP/1.1 ").append(status).append(' ')
                    .append(reason(status)).append("\r\n")
                    .append("content-length: ").append(payload.length).append("\r\n")
                    .append("connection: close\r\n");
            if (contentType != null) {
                head.append("content-type: ").append(contentType).append("; charset=utf-8\r\n");
            }
            head.append("\r\n");
            out.write(head.toString().getBytes(StandardCharsets.ISO_8859_1));
            out.write(payload);
            out.flush();
        }

        void sendEmpty(int status) throws IOException {
            send(status, null, new byte[0]);
        }

        private static String reason(int status) {
            return switch (status) {
                case 200 -> "OK";
                case 201 -> "Created";
                case 204 -> "No Content";
                case 400 -> "Bad Request";
                case 401 -> "Unauthorized";
                case 404 -> "Not Found";
                case 409 -> "Conflict";
                default -> "Unknown";
            };
        }
    }

    FakeAuditServer() throws IOException {
        socket = new ServerSocket();
        socket.bind(new InetSocketAddress("127.0.0.1", 0));
        views.add(view(1, "Errores 5xx", "level:error status:5xx", "24h"));
        acceptor = new Thread(this::acceptLoop, "fake-audit-rs");
        acceptor.setDaemon(true);
        acceptor.start();
    }

    String url() {
        return "http://127.0.0.1:" + socket.getLocalPort();
    }

    @Override
    public void close() {
        try {
            socket.close();
        } catch (IOException ignored) {
            // Se está cerrando.
        }
    }

    private void acceptLoop() {
        while (!socket.isClosed()) {
            Socket connection;
            try {
                connection = socket.accept();
            } catch (IOException e) {
                return;
            }
            Thread worker = new Thread(() -> serve(connection), "fake-audit-rs-conn");
            worker.setDaemon(true);
            worker.start();
        }
    }

    private void serve(Socket connection) {
        try (connection) {
            HttpExchange exchange = read(connection.getInputStream(), connection.getOutputStream());
            if (exchange == null) {
                return;
            }
            String path = exchange.uri.getPath();
            String query = exchange.uri.getRawQuery();
            requests.add(exchange.method + " " + path + (query == null ? "" : "?" + query));
            authHeaders.add(exchange.header("Authorization"));
            route(exchange, exchange.method, path, query == null ? "" : query,
                    new String(exchange.body, StandardCharsets.UTF_8));
        } catch (IOException e) {
            // Conexión cortada por el cliente: sin consecuencias para la prueba.
        }
    }

    private static HttpExchange read(InputStream in, OutputStream out) throws IOException {
        ByteArrayOutputStream head = new ByteArrayOutputStream();
        int last4 = 0;
        int b;
        while ((b = in.read()) >= 0) {
            head.write(b);
            last4 = ((last4 << 8) | b) & 0xffffffff;
            if (last4 == 0x0d0a0d0a) {
                break;
            }
        }
        if (head.size() == 0) {
            return null;
        }
        String[] lines = head.toString(StandardCharsets.ISO_8859_1).split("\r\n");
        String[] requestLine = lines[0].split(" ");
        Map<String, String> headers = new LinkedHashMap<>();
        for (int i = 1; i < lines.length; i++) {
            int colon = lines[i].indexOf(':');
            if (colon > 0) {
                headers.put(lines[i].substring(0, colon).trim().toLowerCase(Locale.ROOT),
                        lines[i].substring(colon + 1).trim());
            }
        }
        int length = Integer.parseInt(headers.getOrDefault("content-length", "0"));
        byte[] body = in.readNBytes(length);
        return new HttpExchange(requestLine[0], URI.create(requestLine[1]), headers, body, out);
    }

    private void route(HttpExchange exchange, String method, String path, String query, String body)
            throws IOException {
        if (path.equals("/health")) {
            json(exchange, 200, "{\"status\":\"ok\",\"schema\":2}");
            return;
        }
        if (path.equals("/api/login")) {
            Map<String, Object> credentials = Json.obj(Json.parse(body));
            if (USER.equals(credentials.get("username")) && PASSWORD.equals(credentials.get("password"))) {
                json(exchange, 200, "{\"token\":\"" + TOKEN + "\",\"username\":\"" + USER + "\"}");
            } else {
                json(exchange, 401, "{\"error\":\"credenciales incorrectas\"}");
            }
            return;
        }
        if (!("Bearer " + TOKEN).equals(exchange.header("Authorization"))) {
            json(exchange, 401, "{\"error\":\"sesión no válida\"}");
            return;
        }
        Map<String, String> params = params(query);
        switch (path) {
            case "/api/logout" -> exchange.sendEmpty(204);
            case "/api/whoami" -> json(exchange, 200, "{\"username\":\"ana\",\"schema\":2}");
            case "/api/search" -> search(exchange, params);
            case "/api/search/export" -> text(exchange, "text/csv",
                    "id,level,source\n1,ERROR,api\n2,WARN,security\n");
            case "/api/search/resolve" -> json(exchange, 200, "{\"resolved\":3}");
            case "/api/views" -> views(exchange, method, body);
            case "/api/metrics/latest" -> json(exchange, 200, Json.write(Map.of("items", latest())));
            case "/api/metrics" -> json(exchange, 200, Json.write(Map.of("name", params.get("name"),
                    "points", series(Long.parseLong(params.getOrDefault("to", "1700003600"))))));
            default -> other(exchange, method, path);
        }
    }

    private void other(HttpExchange exchange, String method, String path) throws IOException {
        if (path.startsWith("/api/views/") && method.equals("DELETE")) {
            long id = Long.parseLong(path.substring("/api/views/".length()));
            boolean removed = views.removeIf(v -> ((Number) v.get("id")).longValue() == id);
            if (removed) {
                exchange.sendEmpty(204);
            } else {
                json(exchange, 404, "{\"error\":\"no existe\"}");
            }
            return;
        }
        if (path.matches("/api/incidents/\\d+/related")) {
            Map<String, Object> out = new LinkedHashMap<>();
            out.put("incident", incident(1, "ERROR", "api", "Fallo al guardar el voto", 500, false));
            out.put("by_correlation", List.of(incident(3, "WARN", "api", "Reintento", 200, false)));
            out.put("around", List.of(incident(4, "DEBUG", "api", "Caché renovada", null, false)));
            out.put("radius", 300);
            json(exchange, 200, Json.write(out));
            return;
        }
        if (path.matches("/api/incidents/\\d+") && method.equals("POST")) {
            if (path.endsWith("/1") && !resolvedFirst) {
                resolvedFirst = true;
                exchange.sendEmpty(204);
            } else {
                json(exchange, 409, "{\"error\":\"el incidente no estaba abierto\"}");
            }
            return;
        }
        json(exchange, 404, "{\"error\":\"ruta desconocida\"}");
    }

    private void search(HttpExchange exchange, Map<String, String> params) throws IOException {
        String q = params.getOrDefault("q", "");
        if (q.contains("color:")) {
            json(exchange, 400, "{\"error\":\"campo desconocido «color» en la posición 1\"}");
            return;
        }
        long to = Long.parseLong(params.getOrDefault("to", "1700003600"));
        long from = Long.parseLong(params.getOrDefault("from", String.valueOf(to - 3600)));
        long bucket = 300;
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("total", 3);
        out.put("limit", 100);
        out.put("offset", Long.parseLong(params.getOrDefault("offset", "0")));
        out.put("from", from);
        out.put("to", to);
        out.put("bucket", bucket);
        out.put("query", q.isEmpty() ? "" : q.trim());
        List<Object> clauses = new ArrayList<>();
        if (q.contains("level:")) {
            clauses.add(Map.of("kind", "term", "field", "level", "negated", false, "label", "level: ERROR",
                    "text", "level:ERROR"));
        }
        out.put("clauses", clauses);
        out.put("by_level", List.of(Map.of("level", "ERROR", "count", 1), Map.of("level", "WARN", "count", 1),
                Map.of("level", "INFO", "count", 0), Map.of("level", "DEBUG", "count", 1)));
        List<Object> histogram = new ArrayList<>();
        histogram.add(Map.of("start", to - 600, "level", "ERROR", "count", 1));
        histogram.add(Map.of("start", to - 600, "level", "WARN", "count", 1));
        histogram.add(Map.of("start", to - 1800, "level", "DEBUG", "count", 1));
        out.put("histogram", histogram);
        out.put("facets", List.of(
                Map.of("field", "level", "values", List.of(Map.of("value", "ERROR", "count", 1),
                        Map.of("value", "WARN", "count", 1))),
                Map.of("field", "source", "values", List.of(Map.of("value", "api", "count", 2),
                        Map.of("value", "security", "count", 1)))));
        out.put("items", List.of(
                incident(1, "ERROR", "api", "Fallo al guardar el voto", 500, resolvedFirst),
                incident(2, "WARN", "security", "Credenciales rechazadas", 401, false),
                incident(3, "DEBUG", "api", "Caché de categorías renovada", null, false)));
        json(exchange, 200, Json.write(out));
    }

    private void views(HttpExchange exchange, String method, String body) throws IOException {
        if (method.equals("POST")) {
            Map<String, Object> incoming = Json.obj(Json.parse(body));
            String name = String.valueOf(incoming.get("name")).trim();
            if (views.stream().anyMatch(v -> name.equalsIgnoreCase(String.valueOf(v.get("name"))))) {
                json(exchange, 409, "{\"error\":\"ya hay una vista con ese nombre\"}");
                return;
            }
            Map<String, Object> created = view(views.size() + 1, name, String.valueOf(incoming.get("query")),
                    String.valueOf(incoming.get("range")));
            views.add(created);
            json(exchange, 201, Json.write(created));
            return;
        }
        json(exchange, 200, Json.write(Map.of("items", new ArrayList<Object>(views))));
    }

    private static Map<String, Object> view(long id, String name, String query, String range) {
        Map<String, Object> view = new LinkedHashMap<>();
        view.put("id", id);
        view.put("name", name);
        view.put("query", query);
        view.put("range", range);
        view.put("created_by", USER);
        view.put("created_at", 1_700_000_000L);
        return view;
    }

    static Map<String, Object> incident(long id, String level, String source, String message, Integer status,
                                        boolean resolved) {
        Map<String, Object> incident = new LinkedHashMap<>();
        incident.put("id", id);
        incident.put("level", level);
        incident.put("source", source);
        incident.put("message", message);
        incident.put("created_at", 1_700_003_000L + id);
        incident.put("resolved", resolved);
        incident.put("detail", "NullPointerException at PostService.react(PostService.java:212)");
        incident.put("actor", "nube_tinta");
        incident.put("host", "api-1");
        incident.put("correlation_id", "req-0047");
        if (status != null) {
            incident.put("http_status", status);
            incident.put("http_method", "POST");
            incident.put("path", "/api/threads/5/posts");
        }
        if (resolved) {
            incident.put("resolved_by", USER);
            incident.put("resolved_at", 1_700_003_500L);
        }
        return incident;
    }

    private static List<Object> latest() {
        long now = System.currentTimeMillis() / 1000;
        List<Object> items = new ArrayList<>();
        items.add(Map.of("name", "http.requests", "value", 4067, "unit", "1", "at", now - 42,
                "host", "api-1"));
        items.add(Map.of("name", "jvm.memory.heap.used", "value", 285_212_672L, "unit", "bytes",
                "at", now - 42, "host", "api-1"));
        items.add(Map.of("name", "http.requests.duration.avg", "value", 40.7, "unit", "ms",
                "at", now - 42));
        return items;
    }

    /** Veinte muestras que terminan en {@code to}, para que caigan dentro de la ventana pedida. */
    private static List<Object> series(long to) {
        List<Object> points = new ArrayList<>();
        for (int i = 0; i < 20; i++) {
            points.add(Map.of("at", to - (19 - i) * 180L, "value", 1000 + i * 150, "unit", "1"));
        }
        return points;
    }

    private static Map<String, String> params(String query) {
        Map<String, String> out = new LinkedHashMap<>();
        for (String pair : query.split("&")) {
            if (pair.isEmpty()) {
                continue;
            }
            int eq = pair.indexOf('=');
            String key = eq < 0 ? pair : pair.substring(0, eq);
            String value = eq < 0 ? "" : URLDecoder.decode(pair.substring(eq + 1), StandardCharsets.UTF_8);
            out.put(key, value);
        }
        return out;
    }

    private static void json(HttpExchange exchange, int status, String body) throws IOException {
        text(exchange, "application/json", body, status);
    }

    private static void text(HttpExchange exchange, String type, String body) throws IOException {
        text(exchange, type, body, 200);
    }

    private static void text(HttpExchange exchange, String type, String body, int status) throws IOException {
        exchange.send(status, type, body.getBytes(StandardCharsets.UTF_8));
    }
}
