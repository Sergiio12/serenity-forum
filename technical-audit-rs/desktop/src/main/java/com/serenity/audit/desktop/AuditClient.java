package com.serenity.audit.desktop;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Cliente del servicio de auditoría técnica ({@code audit-rs}).
 *
 * <p>Habla con las rutas de operador: entra con {@code /api/login}, guarda el token de sesión y lo
 * presenta como {@code Authorization: Bearer}. No conoce la ruta de ingesta ni su token: la
 * aplicación de escritorio lee y resuelve, nunca escribe señales. Es la misma frontera que la
 * consola web y la TUI.
 *
 * <p>Se apoya solo en {@link java.net.http.HttpClient} del JDK: sin dependencias, igual que el
 * módulo al que acompaña.
 */
public final class AuditClient {

    /** El servicio contestó con una sesión no válida o caducada. */
    public static final class SessionExpired extends IOException {
        private static final long serialVersionUID = 1L;

        SessionExpired() {
            super("sesión no válida o caducada");
        }
    }

    /** El servicio contestó con un error explicado (4xx/5xx con cuerpo JSON). */
    public static final class ApiError extends IOException {
        private static final long serialVersionUID = 1L;
        private final int status;

        ApiError(int status, String message) {
            super(message);
            this.status = status;
        }

        /**
         * El estado HTTP que devolvió el servicio.
         *
         * @return el código
         */
        public int status() {
            return status;
        }
    }

    private final HttpClient http;
    private final URI base;
    private volatile String token = "";
    private volatile String username = "";

    /**
     * Crea el cliente contra una dirección base ({@code http://equipo:puerto}).
     *
     * @param baseUrl la dirección del servicio
     */
    public AuditClient(String baseUrl) {
        String trimmed = baseUrl.trim();
        while (trimmed.endsWith("/")) {
            trimmed = trimmed.substring(0, trimmed.length() - 1);
        }
        this.base = URI.create(trimmed);
        this.http = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(5))
                .version(HttpClient.Version.HTTP_1_1)
                .build();
    }

    /**
     * La dirección base.
     *
     * @return la URI
     */
    public URI base() {
        return base;
    }

    /**
     * El operador de la sesión, o cadena vacía.
     *
     * @return el nombre
     */
    public String username() {
        return username;
    }

    /**
     * Si hay un token de sesión guardado.
     *
     * @return {@code true} tras un {@link #login} correcto
     */
    public boolean hasSession() {
        return !token.isEmpty();
    }

    /**
     * Comprueba que el servicio responde, sin sesión.
     *
     * @return el cuerpo de {@code /health}
     * @throws IOException si no contesta
     * @throws InterruptedException si se interrumpe la espera
     */
    public Map<String, Object> health() throws IOException, InterruptedException {
        return Json.obj(send("GET", "/health", null, false));
    }

    /**
     * Abre sesión.
     *
     * @param user el operador
     * @param password su contraseña
     * @throws IOException si las credenciales no valen o el servicio no contesta
     * @throws InterruptedException si se interrumpe la espera
     */
    public void login(String user, String password) throws IOException, InterruptedException {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("username", user);
        body.put("password", password);
        Map<String, Object> response = Json.obj(send("POST", "/api/login", body, false));
        String received = Json.str(response, "token");
        if (received == null || received.isEmpty()) {
            throw new IOException("la sesión no traía token");
        }
        token = received;
        username = Json.str(response, "username") == null ? user : Json.str(response, "username");
    }

    /**
     * Cierra la sesión en el servicio y olvida el token.
     */
    public void logout() {
        try {
            send("POST", "/api/logout", null, true);
        } catch (IOException | InterruptedException ignored) {
            // La sesión local se descarta igual.
        } finally {
            token = "";
            username = "";
        }
    }

    /**
     * Quién soy, para comprobar que la sesión sigue viva.
     *
     * @return el cuerpo de {@code /api/whoami}
     * @throws IOException si la sesión caducó o el servicio no contesta
     * @throws InterruptedException si se interrumpe la espera
     */
    public Map<String, Object> whoami() throws IOException, InterruptedException {
        return Json.obj(send("GET", "/api/whoami", null, true));
    }

    /**
     * La búsqueda del explorador: lista, histograma, facetas y cláusulas.
     *
     * @param query consulta en el lenguaje del servicio
     * @param from principio de la ventana, segundos de época
     * @param to fin de la ventana
     * @param limit filas por página
     * @param offset filas que se saltan
     * @param facets facetas pedidas, o {@code null} para las de por defecto
     * @return el cuerpo de {@code /api/search}
     * @throws IOException si la consulta no vale (400 con explicación) o el servicio falla
     * @throws InterruptedException si se interrumpe la espera
     */
    public Map<String, Object> search(String query, long from, long to, int limit, int offset, String facets)
            throws IOException, InterruptedException {
        StringBuilder path = new StringBuilder("/api/search?")
                .append("q=").append(encode(query))
                .append("&from=").append(from)
                .append("&to=").append(to)
                .append("&limit=").append(limit)
                .append("&offset=").append(offset);
        if (facets != null) {
            path.append("&facets=").append(encode(facets));
        }
        return Json.obj(send("GET", path.toString(), null, true));
    }

    /**
     * Un incidente con su contexto: misma petición y misma fuente alrededor.
     *
     * @param id identificador
     * @param radiusSeconds radio de la ventana «alrededor»
     * @return el cuerpo de {@code /api/incidents/{id}/related}
     * @throws IOException si no existe o el servicio falla
     * @throws InterruptedException si se interrumpe la espera
     */
    public Map<String, Object> related(long id, int radiusSeconds) throws IOException, InterruptedException {
        return Json.obj(send("GET", "/api/incidents/" + id + "/related?radius=" + radiusSeconds, null, true));
    }

    /**
     * Marca un incidente como resuelto.
     *
     * @param id identificador
     * @throws IOException si ya estaba resuelto (409) o el servicio falla
     * @throws InterruptedException si se interrumpe la espera
     */
    public void resolve(long id) throws IOException, InterruptedException {
        send("POST", "/api/incidents/" + id, null, true);
    }

    /**
     * Resuelve lo abierto que cumple un filtro.
     *
     * @param query la consulta
     * @param from principio de la ventana
     * @param to fin de la ventana
     * @return cuántos se resolvieron
     * @throws IOException si la consulta no vale o el servicio falla
     * @throws InterruptedException si se interrumpe la espera
     */
    public long resolveMatching(String query, long from, long to) throws IOException, InterruptedException {
        String path = "/api/search/resolve?q=" + encode(query) + "&from=" + from + "&to=" + to;
        return Json.num(Json.obj(send("POST", path, null, true)), "resolved", 0);
    }

    /**
     * El filtro en CSV, tal como lo emite el servicio.
     *
     * @param query la consulta
     * @param from principio de la ventana
     * @param to fin de la ventana
     * @return el texto CSV
     * @throws IOException si la consulta no vale o el servicio falla
     * @throws InterruptedException si se interrumpe la espera
     */
    public String exportCsv(String query, long from, long to) throws IOException, InterruptedException {
        String path = "/api/search/export?q=" + encode(query) + "&from=" + from + "&to=" + to + "&limit=1000";
        HttpResponse<String> response = raw("GET", path, null, true);
        check(response);
        return response.body();
    }

    /**
     * Las vistas guardadas.
     *
     * @return la lista de objetos con {@code id, name, query, range}
     * @throws IOException si el servicio falla
     * @throws InterruptedException si se interrumpe la espera
     */
    public List<Object> views() throws IOException, InterruptedException {
        return Json.list(Json.obj(send("GET", "/api/views", null, true)).get("items"));
    }

    /**
     * Guarda una vista.
     *
     * @param name nombre único
     * @param query la consulta
     * @param range el intervalo, tal como lo entiende la consola ({@code 1h}, {@code abs:a:b})
     * @throws IOException si el nombre se repite (409) o la consulta no vale (400)
     * @throws InterruptedException si se interrumpe la espera
     */
    public void saveView(String name, String query, String range) throws IOException, InterruptedException {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("name", name);
        body.put("query", query);
        body.put("range", range);
        send("POST", "/api/views", body, true);
    }

    /**
     * Borra una vista.
     *
     * @param id identificador
     * @throws IOException si no existe o el servicio falla
     * @throws InterruptedException si se interrumpe la espera
     */
    public void deleteView(long id) throws IOException, InterruptedException {
        send("DELETE", "/api/views/" + id, null, true);
    }

    /**
     * La última muestra de cada métrica.
     *
     * @return lista de objetos con {@code name, value, unit, at, host}
     * @throws IOException si el servicio falla
     * @throws InterruptedException si se interrumpe la espera
     */
    public List<Object> metricsLatest() throws IOException, InterruptedException {
        return Json.list(Json.obj(send("GET", "/api/metrics/latest", null, true)).get("items"));
    }

    /**
     * La serie de una métrica.
     *
     * @param name nombre de la métrica
     * @param from principio de la ventana
     * @param to fin de la ventana
     * @return lista de puntos con {@code at, value, unit}
     * @throws IOException si el servicio falla
     * @throws InterruptedException si se interrumpe la espera
     */
    public List<Object> metricSeries(String name, long from, long to) throws IOException, InterruptedException {
        String path = "/api/metrics?name=" + encode(name) + "&from=" + from + "&to=" + to + "&limit=2000";
        return Json.list(Json.obj(send("GET", path, null, true)).get("points"));
    }

    // ---- transporte -------------------------------------------------------

    private Object send(String method, String path, Object body, boolean withSession)
            throws IOException, InterruptedException {
        HttpResponse<String> response = raw(method, path, body, withSession);
        check(response);
        if (response.statusCode() == 204 || response.body().isEmpty()) {
            return Map.of();
        }
        try {
            return Json.parse(response.body());
        } catch (IllegalArgumentException e) {
            throw new IOException("respuesta ilegible de " + path + ": " + e.getMessage(), e);
        }
    }

    private HttpResponse<String> raw(String method, String path, Object body, boolean withSession)
            throws IOException, InterruptedException {
        HttpRequest.Builder request = HttpRequest.newBuilder(base.resolve(path))
                .timeout(Duration.ofSeconds(20))
                .header("accept", "application/json, text/csv");
        if (withSession && !token.isEmpty()) {
            request.header("authorization", "Bearer " + token);
        }
        if (body == null) {
            request.method(method, HttpRequest.BodyPublishers.noBody());
        } else {
            request.header("content-type", "application/json")
                    .method(method, HttpRequest.BodyPublishers.ofString(Json.write(body), StandardCharsets.UTF_8));
        }
        try {
            return http.send(request.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        } catch (java.net.ConnectException e) {
            throw new IOException("no hay servicio en " + base + " (" + e.getMessage() + ")", e);
        }
    }

    private void check(HttpResponse<String> response) throws IOException {
        int status = response.statusCode();
        if (status >= 200 && status < 300) {
            return;
        }
        String message = "el servicio contestó " + status;
        try {
            String explained = Json.str(Json.obj(Json.parse(response.body())), "error");
            if (explained != null) {
                message = explained;
            }
        } catch (IllegalArgumentException ignored) {
            // Sin cuerpo JSON: vale el mensaje genérico.
        }
        if (status == 401 && !response.uri().getPath().endsWith("/api/login")) {
            token = "";
            throw new SessionExpired();
        }
        throw new ApiError(status, message);
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8);
    }
}
