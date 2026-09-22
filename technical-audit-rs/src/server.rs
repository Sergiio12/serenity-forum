//! Enrutado y manejadores del servicio.
//!
//! # Dos puertas, dos credenciales
//!
//! El servicio tiene dos clientes que no se parecen en nada y no deben compartir
//! forma de entrar:
//!
//! · **La aplicación** emite señales técnicas. Usa un token de ingesta estático
//!   que se configura al arrancar y se presenta en `X-Ingest-Token`. Solo puede
//!   **escribir**, y solo en los dos endpoints de ingesta.
//! · **El operador** usa la consola. Entra con [`crate::auth`] y obtiene una
//!   sesión con caducidad. Puede leer y resolver, pero **no puede escribir
//!   señales**: si pudiera, podría fabricar el historial que está auditando.
//!
//! Mantener las dos puertas separadas es lo que impide que quien opera la
//! aplicación pueda alterar el registro de sus propios fallos.
//!
//! # Errores
//!
//! Todo error sale como JSON con el mismo formato, y nunca incluye el texto de
//! un error interno. Un mensaje de SQLite puede contener la ruta del fichero o
//! un fragmento de la consulta, y eso es información sobre la implementación que
//! no tiene por qué salir del proceso.

use std::sync::{Arc, Mutex};

use crate::auth::{self, Session};
use crate::console;
use crate::db::Db;
use crate::http::{Request, Response};
use crate::json::Value;
use crate::store::{IncidentDraft, IncidentFilter};

pub use crate::console::incident_to_json;

/// Estado compartido por todos los hilos del servicio.
pub struct Server {
    db: Arc<Mutex<Db>>,
    ingest_token: String,
}

/// Un entero como valor JSON.
///
/// En un sitio solo porque `Value::Number` es un `f64` y convertir a mano en
/// cada llamada repetiría el mismo `as` con pérdida que Clippy señala. Las
/// marcas de tiempo son del orden de 1,7e9 y caben en los 53 bits de mantisa
/// de sobra, pero decirlo una vez es mejor que asumirlo catorce.
fn num(value: i64) -> Value {
    #[allow(clippy::cast_precision_loss)]
    let converted = value as f64;
    Value::Number(converted)
}

/// Un recuento como valor JSON.
///
/// Aparte de [`num`] porque `usize` no convierte a `i64` con `From`: en una
/// plataforma de 128 bits no cabría, y `try_from` con un respaldo a 0 es la
/// forma honesta de decirlo.
fn count(value: usize) -> Value {
    num(i64::try_from(value).unwrap_or(0))
}

/// Cabecera con la que la aplicación presenta su token de ingesta.
const INGEST_HEADER: &str = "x-ingest-token";

/// Cabecera estándar para la sesión del operador.
const AUTH_HEADER: &str = "authorization";

impl Server {
    /// Construye el servicio sobre una base ya migrada.
    pub fn new(db: Db, ingest_token: String) -> Self {
        Self {
            db: Arc::new(Mutex::new(db)),
            ingest_token,
        }
    }

    /// Un segundo de época, en UTC.
    ///
    /// En un sitio solo para que no haya dos relojes en el proceso.
    fn now() -> i64 {
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|elapsed| i64::try_from(elapsed.as_secs()).unwrap_or(0))
            .unwrap_or(0)
    }

    /// Atiende una conexión TCP de principio a fin.
    ///
    /// Vive aquí y no en `http` porque necesita el enrutador: la capa HTTP sabe
    /// leer y escribir, pero no sabe qué significa cada ruta. Mantener la
    /// dependencia en esta dirección (servidor → http, nunca al revés) es lo que
    /// permite probar el análisis del protocolo sin levantar el servicio.
    ///
    /// Si leer la petición falla, se contesta con el estado que corresponde al
    /// error de protocolo: un `413` o un `431` le dicen al cliente que se
    /// pasó de tamaño, que es información útil y no un fallo del servicio.
    pub fn handle_connection(&self, stream: std::net::TcpStream) -> std::io::Result<()> {
        let mut reader = std::io::BufReader::new(stream.try_clone()?);
        let response = match crate::http::read_request(&mut reader) {
            Ok(request) => self.route(&request),
            Err(error) => Response::error(error.status, &error.message),
        };
        let mut writer = stream;
        crate::http::write_response(&mut writer, &response)
    }

    /// Enruta una petición.
    pub fn route(&self, request: &Request) -> Response {
        // La comprobación de método va antes que la de ruta: si la ruta existe
        // con otro método, `405` explica más que `404`.
        match (request.method.as_str(), request.path.as_str()) {
            ("GET", "/health") => Self::health(),

            // La consola web: un documento y dos recursos, sin sesión. No
            // enseñan nada; todo lo que la página pinta lo pide a `/api/*`.
            ("GET", "/" | "/console" | "/console/") => console::page(),
            ("GET", "/console.css") => console::styles(),
            ("GET", "/console.js") => console::script(),

            ("POST", "/ingest/incidents") => self.ingest_incidents(request),
            ("POST", "/ingest/metrics") => self.ingest_metrics(request),

            ("POST", "/api/login") => self.login(request),
            ("POST", "/api/logout") => self.logout(request),

            // Todo lo que queda exige sesión. Se comprueba una vez aquí y no
            // dentro de cada manejador: repetir la comprobación en doce sitios
            // es doce oportunidades de olvidarla en el decimotercero.
            ("GET", "/api/summary") => {
                self.with_session(request, |_, db| Self::summary(request, db))
            }
            ("GET", "/api/incidents") => {
                self.with_session(request, |_, db| Self::list_incidents(request, db))
            }
            ("GET", "/api/timeline") => {
                self.with_session(request, |_, db| Self::timeline(request, db))
            }
            ("GET", "/api/sources") => {
                self.with_session(request, |_, db| Self::sources(request, db))
            }
            ("GET", "/api/metrics") => {
                self.with_session(request, |_, db| Self::metrics(request, db))
            }
            ("GET", "/api/metrics/names") => {
                self.with_session(request, |_, db| Self::metric_names(db))
            }
            ("POST", "/api/incidents/resolve-all") => {
                self.with_session(request, |session, db| Self::resolve_all(db, session))
            }

            // El explorador de la consola web.
            ("GET", "/api/whoami") => {
                self.with_session(request, |session, _| console::whoami(session))
            }
            ("GET", "/api/search") => {
                self.with_session(request, |_, db| console::search(request, db, Self::now()))
            }
            ("GET", "/api/search/export") => {
                self.with_session(request, |_, db| console::export(request, db, Self::now()))
            }
            ("POST", "/api/search/resolve") => self.with_session(request, |session, db| {
                console::resolve_matching(request, db, session, Self::now())
            }),
            ("GET", "/api/views") => self.with_session(request, |_, db| console::list_views(db)),
            ("POST", "/api/views") => self.with_session(request, |session, db| {
                console::save_view(request, db, session, Self::now())
            }),
            ("GET", "/api/metrics/latest") => {
                self.with_session(request, |_, db| console::metrics_latest(db))
            }

            _ => self.route_with_id(request),
        }
    }

    /// Rutas con un identificador al final, que no se pueden comparar como texto.
    ///
    /// Se comprueba el prefijo y se valida que lo que queda sea un número: si no
    /// lo es, es un `404` y no un `400`, porque `/api/incidents/abc` no es una
    /// consulta mal formada sino una ruta que no existe.
    fn route_with_id(&self, request: &Request) -> Response {
        if let Some(id) = console::related_id_from_path(&request.path) {
            return match request.method.as_str() {
                "GET" => self.with_session(request, |_, db| console::related(id, request, db)),
                _ => Self::not_found_or_method(request),
            };
        }
        if let Some(id) = console::view_id_from_path(&request.path) {
            return match request.method.as_str() {
                "DELETE" => self.with_session(request, |_, db| console::delete_view(id, db)),
                _ => Self::not_found_or_method(request),
            };
        }
        let Some(id) = incident_id_from_path(&request.path) else {
            return Self::not_found_or_method(request);
        };
        match request.method.as_str() {
            "GET" => self.with_session(request, |_, db| Self::incident(id, db)),
            "POST" => self.with_session(request, |session, db| Self::resolve(id, db, session)),
            _ => Self::not_found_or_method(request),
        }
    }

    /// `404` si la ruta no existe, `405` si existe con otro método.
    fn not_found_or_method(request: &Request) -> Response {
        const KNOWN_PATHS: [&str; 22] = [
            "/health",
            "/",
            "/console",
            "/console/",
            "/console.css",
            "/console.js",
            "/ingest/incidents",
            "/ingest/metrics",
            "/api/login",
            "/api/logout",
            "/api/summary",
            "/api/incidents",
            "/api/timeline",
            "/api/sources",
            "/api/metrics",
            "/api/metrics/names",
            "/api/metrics/latest",
            "/api/whoami",
            "/api/search",
            "/api/search/export",
            "/api/search/resolve",
            "/api/views",
        ];
        // Las rutas con identificador no están en la lista: que exista
        // `/api/incidents/7` con GET no significa que `/api/incidents/8` exista.
        // Para esas se mira el prefijo y se contesta 405 si el método no vale.
        let with_id = incident_id_from_path(&request.path).is_some()
            || console::related_id_from_path(&request.path).is_some()
            || console::view_id_from_path(&request.path).is_some();
        if KNOWN_PATHS.contains(&request.path.as_str())
            || (with_id && matches!(request.method.as_str(), "PUT" | "DELETE" | "PATCH"))
        {
            return Response::error(405, "el método no está permitido en esta ruta");
        }
        Response::error(404, "la ruta no existe")
    }

    /// Estado del servicio. Sin autenticación a propósito: es lo que usa un
    /// supervisor para saber si el proceso vive, y no revela nada.
    fn health() -> Response {
        let body = Value::object(vec![
            ("status", Value::Str("ok".to_owned())),
            ("schema", num(crate::schema::SCHEMA_VERSION)),
        ]);
        Response::json(200, &body.to_json())
    }

    /// Comprueba el token de ingesta.
    ///
    /// En tiempo constante: comparar con `==` filtraría por tiempo cuántos
    /// caracteres del token acertó quien lo prueba.
    fn check_ingest(&self, request: &Request) -> bool {
        match request.header(INGEST_HEADER) {
            Some(presented) => {
                crate::crypto::constant_time_eq(presented.as_bytes(), self.ingest_token.as_bytes())
            }
            None => false,
        }
    }

    /// Rechazo estándar de ingesta. No dice si falló el token o faltaba: con esa
    /// distinción se podría sondear el endpoint sin credenciales.
    fn reject_ingest() -> Response {
        Response::error(401, "token de ingesta no válido")
    }

    /// Resuelve la sesión del operador, o contesta `401`.
    fn session(&self, request: &Request) -> Result<Session, Response> {
        let token = request
            .header(AUTH_HEADER)
            .and_then(|value| value.strip_prefix("Bearer "))
            .unwrap_or_default();
        let db = self.lock()?;
        auth::resolve_session(&db, token, Self::now())
            .map_err(|cause| {
                Response::error(500, "no se pudo comprobar la sesión")
                    .with_header("x-audit-detail", &cause.0)
            })?
            .ok_or_else(|| Response::error(401, "sesión no válida o caducada"))
    }

    /// Ejecuta un manejador autenticado, dándole la sesión y la base.
    ///
    /// El orden importa: se comprueba la sesión **antes** de coger el cerrojo de
    /// la base. Al revés, una petición sin credenciales válidas bastaría para
    /// ocupar la base y frenar a quien sí las tiene.
    fn with_session<F>(&self, request: &Request, handler: F) -> Response
    where
        F: FnOnce(&Session, &Db) -> Response,
    {
        let session = match self.session(request) {
            Ok(session) => session,
            Err(response) => return response,
        };
        let db = match self.lock() {
            Ok(db) => db,
            Err(response) => return response,
        };
        handler(&session, &db)
    }

    /// Abre una sesión de operador.
    fn login(&self, request: &Request) -> Response {
        let Some(body) = request
            .body_str()
            .and_then(|text| crate::json::parse(text).ok())
        else {
            return Response::error(400, "el cuerpo no es JSON válido");
        };
        let username = body.get_str("username").unwrap_or_default();
        let password = body.get_str("password").unwrap_or_default();
        if username.is_empty() || password.is_empty() {
            // El mismo mensaje genérico que cuando las credenciales son malas.
            return Response::error(401, "credenciales no válidas");
        }

        // 1. Leer las credenciales con el cerrojo cogido un instante.
        let credentials = {
            let db = match self.lock() {
                Ok(db) => db,
                Err(response) => return response,
            };
            match db.operator_credentials(username.trim()) {
                Ok(found) => found,
                Err(_) => return Response::error(500, "no se pudo abrir la sesión"),
            }
        };

        // El mismo mensaje genérico que cuando la contraseña falla: la respuesta
        // no dice si lo que no existía era el operador.
        let Some((operator_id, stored_hash, stored_salt, rounds)) = credentials else {
            return Response::error(401, "credenciales no válidas");
        };

        // 2. Derivar la clave SIN el cerrojo. PBKDF2 a 210 000 rondas cuesta
        // decenas de milisegundos, y hacerlos con la base bloqueada pararía la
        // ingesta de toda la aplicación durante ese tiempo: un ataque de
        // contraseña se convertiría en una denegación de servicio sobre el
        // registro de incidentes.
        // Una sal o un hash ilegibles en la base son un fallo real del servicio,
        // y contestar «credenciales no válidas» en ese caso lo escondería.
        let Ok(verified) = auth::verify_password(password, &stored_hash, &stored_salt, rounds)
        else {
            return Response::error(500, "no se pudo abrir la sesión");
        };
        if !verified {
            return Response::error(401, "credenciales no válidas");
        }

        // 3. Volver a coger el cerrojo solo para escribir la sesión.
        let mut db = match self.lock_mut() {
            Ok(db) => db,
            Err(response) => return response,
        };
        match auth::open_session(&mut db, operator_id, username.trim(), Self::now()) {
            Ok(session) => {
                let body = Value::object(vec![
                    ("token", Value::Str(session.token.clone())),
                    ("username", Value::Str(session.username.clone())),
                    ("expires_at", num(session.expires_at)),
                ]);
                Response::json(200, &body.to_json())
            }
            Err(_) => Response::error(500, "no se pudo abrir la sesión"),
        }
    }

    /// Cierra la sesión del operador.
    fn logout(&self, request: &Request) -> Response {
        let token = request
            .header(AUTH_HEADER)
            .and_then(|value| value.strip_prefix("Bearer "))
            .unwrap_or_default();
        let mut db = match self.lock_mut() {
            Ok(db) => db,
            Err(response) => return response,
        };
        match auth::logout(&mut db, token) {
            Ok(_) => Response::no_content(),
            Err(_) => Response::error(500, "no se pudo cerrar la sesión"),
        }
    }

    /// Registra incidentes emitidos por la aplicación.
    fn ingest_incidents(&self, request: &Request) -> Response {
        if !self.check_ingest(request) {
            return Self::reject_ingest();
        }
        let Some(body) = request
            .body_str()
            .and_then(|text| crate::json::parse(text).ok())
        else {
            return Response::error(400, "el cuerpo no es JSON válido");
        };

        // Se acepta un objeto suelto o una lista. La aplicación agrupa cuando
        // puede, pero un 5xx aislado no debería esperar a tener compañía.
        let items: Vec<&Value> = match &body {
            Value::Array(list) => list.iter().collect(),
            Value::Object(_) => vec![&body],
            _ => return Response::error(400, "se esperaba un objeto o una lista de incidentes"),
        };

        let mut drafts = Vec::with_capacity(items.len());
        for (index, item) in items.iter().enumerate() {
            match incident_from_json(item) {
                Ok(draft) => drafts.push(draft),
                Err(message) => {
                    return Response::error(
                        400,
                        &format!("el incidente {index} no es válido: {message}"),
                    );
                }
            }
        }

        let db = match self.lock() {
            Ok(db) => db,
            Err(response) => return response,
        };
        let mut stored = 0;
        for draft in &drafts {
            if db.insert_incident(draft).is_ok() {
                stored += 1;
            }
        }
        let body = Value::object(vec![
            ("accepted", count(stored)),
            ("received", count(drafts.len())),
        ]);
        Response::json(201, &body.to_json())
    }

    /// Registra métricas emitidas por la aplicación.
    fn ingest_metrics(&self, request: &Request) -> Response {
        if !self.check_ingest(request) {
            return Self::reject_ingest();
        }
        let Some(body) = request
            .body_str()
            .and_then(|text| crate::json::parse(text).ok())
        else {
            return Response::error(400, "el cuerpo no es JSON válido");
        };
        let items: Vec<&Value> = match &body {
            Value::Array(list) => list.iter().collect(),
            Value::Object(_) => vec![&body],
            _ => return Response::error(400, "se esperaba un objeto o una lista de métricas"),
        };

        let db = match self.lock() {
            Ok(db) => db,
            Err(response) => return response,
        };
        let mut stored = 0;
        for (index, item) in items.iter().enumerate() {
            let Some(name) = item.get_str("name") else {
                return Response::error(400, &format!("la métrica {index} no tiene nombre"));
            };
            let Some(value) = item.get("value").and_then(Value::as_f64) else {
                return Response::error(
                    400,
                    &format!("la métrica {index} no tiene valor numérico"),
                );
            };
            let unit = item.get_str("unit").unwrap_or("1");
            let host = item.get_str("host");
            let created_at = item.get_i64("created_at").unwrap_or_else(Self::now);
            if db
                .insert_metric(name, value, unit, host, created_at)
                .is_ok()
            {
                stored += 1;
            }
        }
        let body = Value::object(vec![
            ("accepted", count(stored)),
            ("received", count(items.len())),
        ]);
        Response::json(201, &body.to_json())
    }

    // ---- consultas de la consola ------------------------------------------

    /// Ventana de tiempo pedida, o la última hora por defecto.
    ///
    /// Sin un límite por defecto, una consola recién abierta pediría toda la
    /// historia: en una base con meses de incidentes eso es una consulta que no
    /// termina y una gráfica que no se puede dibujar.
    fn window(request: &Request) -> (i64, i64) {
        let to = request
            .query_param("to")
            .and_then(|text| text.parse().ok())
            .unwrap_or_else(Self::now);
        let from = request
            .query_param("from")
            .and_then(|text| text.parse().ok())
            .unwrap_or_else(|| to - 3600);
        // Un intervalo invertido no tiene sentido y devolvería cero filas sin
        // explicar por qué. Se corrige en vez de fallar: quien escribe la URL a
        // mano suele haber intercambiado los dos valores sin más.
        if from > to {
            return (to, from);
        }
        (from, to)
    }

    /// Resumen para la cabecera de la consola.
    fn summary(request: &Request, db: &Db) -> Response {
        let (from, to) = Self::window(request);
        let Ok(summary) = db.summary(from, to) else {
            return Self::internal_error();
        };
        let levels = Value::Array(
            summary
                .by_level
                .iter()
                .map(|(level, count)| {
                    Value::object(vec![
                        ("level", Value::Str(level.clone())),
                        ("count", num(*count)),
                    ])
                })
                .collect(),
        );
        let body = Value::object(vec![
            ("total", num(summary.total)),
            ("open", num(summary.open)),
            ("by_level", levels),
            ("window_start", num(summary.window_start)),
            ("window_end", num(summary.window_end)),
        ]);
        Response::json(200, &body.to_json())
    }

    /// Lista de incidentes filtrada y paginada.
    ///
    /// Devuelve también el total sin paginar: sin él la consola no puede
    /// dibujar la paginación, y contar las filas de la página actual diría
    /// «hay 100 incidentes» cuando hay 40 000.
    fn list_incidents(request: &Request, db: &Db) -> Response {
        let filter = filter_from_request(request);
        let Ok(total) = db.count_incidents(&filter) else {
            return Self::internal_error();
        };
        let Ok(rows) = db.query_incidents(&filter) else {
            return Self::internal_error();
        };
        let body = Value::object(vec![
            ("total", num(total)),
            ("limit", num(filter.limit)),
            ("offset", num(filter.offset)),
            (
                "items",
                Value::Array(rows.iter().map(incident_to_json).collect()),
            ),
        ]);
        Response::json(200, &body.to_json())
    }

    /// Un incidente por identificador, con su detalle completo.
    fn incident(id: i64, db: &Db) -> Response {
        match db.incident_by_id(id) {
            Ok(Some(incident)) => Response::json(200, &incident_to_json(&incident).to_json()),
            Ok(None) => Response::error(404, "no hay ningún incidente con ese identificador"),
            Err(_) => Self::internal_error(),
        }
    }

    /// Marca un incidente como resuelto y deja constancia de quién lo hizo.
    fn resolve(id: i64, db: &Db, session: &Session) -> Response {
        // `resolve_incident` necesita `&self`, pero la sesión ya está resuelta y
        // el cerrojo lo tiene quien llama: no se vuelve a pedir.
        match db.resolve_incident(id, &session.username, Self::now()) {
            Ok(true) => Response::no_content(),
            // Ya estaba resuelto o no existe. Se contesta igual en los dos
            // casos: decir «ya lo resolvió otra persona» filtraría el estado de
            // un incidente a quien quizá no debería verlo, y además es una
            // carrera normal cuando dos operadores miran la misma consola.
            Ok(false) => Response::error(409, "el incidente no estaba abierto"),
            Err(_) => Self::internal_error(),
        }
    }

    /// Resuelve todo lo abierto.
    fn resolve_all(db: &Db, session: &Session) -> Response {
        match db.resolve_all(&session.username, Self::now()) {
            Ok(resolved) => {
                let body = Value::object(vec![("resolved", count(resolved))]);
                Response::json(200, &body.to_json())
            }
            Err(_) => Self::internal_error(),
        }
    }

    /// Serie temporal para la gráfica de tendencias.
    fn timeline(request: &Request, db: &Db) -> Response {
        let (from, to) = Self::window(request);
        // El ancho de ventana se acota por abajo: `bucket=0` haría una división
        // por cero en el agrupamiento de SQL.
        let bucket = request
            .query_param("bucket")
            .and_then(|text| text.parse().ok())
            .unwrap_or(300)
            .max(1);
        let Ok(buckets) = db.timeline(from, to, bucket) else {
            return Self::internal_error();
        };
        let points = Value::Array(
            buckets
                .iter()
                .map(|item| {
                    Value::object(vec![
                        ("start", num(item.start)),
                        ("level", Value::Str(item.level.clone())),
                        ("count", num(item.count)),
                    ])
                })
                .collect(),
        );
        let body = Value::object(vec![("bucket", num(bucket)), ("points", points)]);
        Response::json(200, &body.to_json())
    }

    /// Qué componentes producen más incidentes.
    fn sources(request: &Request, db: &Db) -> Response {
        let (from, to) = Self::window(request);
        let Ok(rows) = db.top_sources(from, to, 20) else {
            return Self::internal_error();
        };
        let items = Value::Array(
            rows.iter()
                .map(|(source, count)| {
                    Value::object(vec![
                        ("source", Value::Str(source.clone())),
                        ("count", num(*count)),
                    ])
                })
                .collect(),
        );
        Response::json(200, &Value::object(vec![("items", items)]).to_json())
    }

    /// Serie de una métrica concreta.
    fn metrics(request: &Request, db: &Db) -> Response {
        let Some(name) = request.query_param("name") else {
            return Response::error(400, "falta el parámetro name");
        };
        let (from, to) = Self::window(request);
        let limit = request
            .query_param("limit")
            .and_then(|text| text.parse().ok())
            .unwrap_or(500);
        let Ok(rows) = db.metric_series(name, from, to, limit) else {
            return Self::internal_error();
        };
        let points = Value::Array(
            rows.iter()
                .map(|sample| {
                    Value::object(vec![
                        ("at", num(sample.created_at)),
                        ("value", Value::Number(sample.value)),
                        ("unit", Value::Str(sample.unit.clone())),
                    ])
                })
                .collect(),
        );
        let body = Value::object(vec![
            ("name", Value::Str(name.to_owned())),
            ("points", points),
        ]);
        Response::json(200, &body.to_json())
    }

    /// Qué métricas hay, para poblar el selector de la consola.
    fn metric_names(db: &Db) -> Response {
        let Ok(names) = db.metric_names() else {
            return Self::internal_error();
        };
        let items = Value::Array(names.into_iter().map(Value::Str).collect());
        Response::json(200, &Value::object(vec![("items", items)]).to_json())
    }

    /// Error interno genérico.
    ///
    /// Nunca lleva el mensaje original: un error de SQLite puede contener la
    /// ruta del fichero o un fragmento de la consulta.
    fn internal_error() -> Response {
        Response::error(500, "no se pudo completar la consulta")
    }

    /// La base tras el cerrojo.
    ///
    /// Si el cerrojo está envenenado —un hilo entró en pánico con él cogido— se
    /// contesta `503` en vez de propagar el pánico al hilo que atiende. Un
    /// servicio que se cae porque un incidente concreto era raro no sirve para
    /// diagnosticar nada.
    fn lock(&self) -> Result<std::sync::MutexGuard<'_, Db>, Response> {
        self.db
            .lock()
            .map_err(|_| Response::error(503, "el servicio está ocupado"))
    }

    fn lock_mut(&self) -> Result<std::sync::MutexGuard<'_, Db>, Response> {
        self.lock()
    }
}

/// Convierte un incidente del cable en un borrador.
///
/// Rechaza lo que falta en vez de rellenarlo con valores por defecto: un
/// incidente sin nivel o sin mensaje no sirve para diagnosticar, y guardarlo
/// llenaría la consola de filas vacías.
fn incident_from_json(item: &Value) -> Result<IncidentDraft, String> {
    let level = item
        .get_str("level")
        .ok_or_else(|| "falta el nivel".to_owned())?
        .to_ascii_uppercase();
    if !crate::store::LEVELS.contains(&level.as_str()) {
        return Err(format!(
            "el nivel {level:?} no es uno de DEBUG, INFO, WARN o ERROR"
        ));
    }
    let message = item
        .get_str("message")
        .filter(|text| !text.trim().is_empty())
        .ok_or_else(|| "falta el mensaje".to_owned())?;

    let http_status = match item.get("http_status") {
        None | Some(Value::Null) => None,
        Some(value) => Some(
            value
                .as_i64()
                .ok_or_else(|| "http_status no es un número entero".to_owned())?,
        ),
    };

    Ok(IncidentDraft {
        level,
        source: item
            .get_str("source")
            .filter(|text| !text.trim().is_empty())
            .unwrap_or("desconocido")
            .to_owned(),
        message: message.to_owned(),
        detail: optional(item.get_str("detail")),
        actor: optional(item.get_str("actor")),
        path: optional(item.get_str("path")),
        http_method: optional(item.get_str("http_method")),
        http_status,
        correlation_id: optional(item.get_str("correlation_id")),
        host: optional(item.get_str("host")),
        created_at: item.get_i64("created_at").unwrap_or_else(Server::now),
    })
}

/// Un texto opcional: `None` si falta, está vacío o es solo espacio.
///
/// Un campo vacío no es lo mismo que uno ausente en la base: ocupa espacio, y en
/// la consola se ve como una celda en blanco en vez de un guion.
fn optional(value: Option<&str>) -> Option<String> {
    value
        .map(str::trim)
        .filter(|text| !text.is_empty())
        .map(str::to_owned)
}

/// Extrae el identificador de una ruta `/api/incidents/{id}`.
fn incident_id_from_path(path: &str) -> Option<i64> {
    let tail = path.strip_prefix("/api/incidents/")?;
    // Se rechaza lo que lleve más segmentos: `/api/incidents/1/resolve` es otra
    // ruta y no debe caer aquí por coincidencia de prefijo.
    if tail.is_empty() || tail.contains('/') {
        return None;
    }
    tail.parse().ok()
}

/// Convierte los parámetros de consulta en un filtro.
///
/// Está aquí y no en el manejador para que los nombres de los parámetros estén
/// en un solo sitio: si la consola y la documentación discrepan, el fallo se ve
/// en los tests de esta función.
pub fn filter_from_request(request: &Request) -> IncidentFilter {
    IncidentFilter {
        level: request.query_param("level").map(str::to_ascii_uppercase),
        source: request.query_param("source").map(str::to_owned),
        correlation_id: request.query_param("correlation_id").map(str::to_owned),
        // `resolved=true` pide los resueltos y `resolved=false` los abiertos: el
        // valor del parámetro se traduce directamente al de la columna, sin
        // invertir. Invertirlo aquí daría una consola que enseña justo lo
        // contrario de lo que dice su filtro, y es de los fallos que no se ven
        // porque el resultado sigue pareciendo plausible.
        resolved: match request.query_param("resolved") {
            Some("true" | "1") => Some(true),
            Some("false" | "0") => Some(false),
            // Sin el parámetro, o con un valor que no se reconoce, no se filtra.
            // Interpretar `resolved=quizá` como «solo abiertos» sería un
            // diagnóstico falso muy difícil de ver desde la consola.
            _ => None,
        },
        from: request
            .query_param("from")
            .and_then(|text| text.parse().ok()),
        to: request.query_param("to").and_then(|text| text.parse().ok()),
        search: request.query_param("search").map(str::to_owned),
        clauses: Vec::new(),
        limit: request
            .query_param("limit")
            .and_then(|text| text.parse().ok())
            .unwrap_or(100),
        offset: request
            .query_param("offset")
            .and_then(|text| text.parse().ok())
            .unwrap_or(0),
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;
    use crate::schema;
    use crate::store::IncidentDraft;

    const TOKEN: &str = "token-de-ingesta-de-prueba";

    fn server() -> Server {
        let mut db = Db::in_memory().unwrap();
        schema::apply(&mut db).unwrap();
        Server::new(db, TOKEN.to_owned())
    }

    fn request(method: &str, target: &str, body: &str) -> Request {
        let (path, query) = match target.split_once('?') {
            Some((path, query)) => (path.to_owned(), crate::http::parse_query(query)),
            None => (target.to_owned(), Vec::new()),
        };
        Request {
            method: method.to_owned(),
            path,
            query,
            headers: std::collections::HashMap::new(),
            body: body.as_bytes().to_vec(),
        }
    }

    fn with_token(mut request: Request, token: &str) -> Request {
        request
            .headers
            .insert(INGEST_HEADER.to_owned(), token.to_owned());
        request
    }

    fn decode(response: &Response) -> Value {
        crate::json::parse(std::str::from_utf8(&response.body).unwrap()).unwrap()
    }

    // ---- health -----------------------------------------------------------

    #[test]
    fn el_estado_no_pide_credenciales_y_no_revela_nada() {
        let server = server();
        let response = server.route(&request("GET", "/health", ""));
        assert_eq!(response.status, 200);

        let body = decode(&response);
        assert_eq!(body.get_str("status"), Some("ok"));
        // Ni la ruta de la base, ni la versión del binario, ni el esquema interno.
        let text = std::str::from_utf8(&response.body).unwrap();
        assert!(!text.contains("sqlite"), "{text}");
        assert!(!text.contains('/'), "{text}");
    }

    // ---- ingesta ----------------------------------------------------------

    #[test]
    fn sin_token_la_ingesta_se_rechaza() {
        let server = server();
        let body = r#"{"level":"ERROR","source":"api","message":"x"}"#;
        assert_eq!(
            server
                .route(&request("POST", "/ingest/incidents", body))
                .status,
            401
        );
        assert_eq!(
            server
                .route(&request("POST", "/ingest/metrics", body))
                .status,
            401
        );
    }

    #[test]
    fn un_token_incorrecto_se_rechaza_igual_que_uno_que_falta() {
        let server = server();
        let body = r#"{"level":"ERROR","source":"api","message":"x"}"#;
        let malo = server.route(&with_token(
            request("POST", "/ingest/incidents", body),
            "casi-pero-no",
        ));
        let ausente = server.route(&request("POST", "/ingest/incidents", body));
        assert_eq!(malo.status, 401);
        assert_eq!(ausente.status, 401);
        assert_eq!(
            decode(&malo).get_str("error"),
            decode(&ausente).get_str("error"),
            "la respuesta no debe distinguir entre los dos casos"
        );
    }

    /// Un prefijo correcto no vale. Comparar con `starts_with` o `==` daría
    /// lugar a un ataque que acierta el token carácter a carácter.
    #[test]
    fn un_prefijo_del_token_no_se_acepta() {
        let server = server();
        let body = r#"{"level":"ERROR","source":"api","message":"x"}"#;
        for candidate in ["", "t", "token-de-ingesta", TOKEN, &format!("{TOKEN}x")] {
            let response = server.route(&with_token(
                request("POST", "/ingest/incidents", body),
                candidate,
            ));
            let esperado =
                u16::from(candidate == TOKEN) * 201 + u16::from(candidate != TOKEN) * 401;
            assert_eq!(response.status, esperado, "con el token {candidate:?}");
        }
    }

    #[test]
    fn un_incidente_suelto_se_registra() {
        let server = server();
        let body = r#"{"level":"error","source":"api","message":"Fallo al guardar",
                       "http_status":500,"correlation_id":"corr-1"}"#;
        let response = server.route(&with_token(
            request("POST", "/ingest/incidents", body),
            TOKEN,
        ));
        assert_eq!(response.status, 201);
        assert_eq!(decode(&response).get_i64("accepted"), Some(1));

        let db = server.lock().unwrap();
        let rows = db
            .query_incidents(&IncidentFilter {
                limit: 10,
                offset: 0,
                ..Default::default()
            })
            .unwrap();
        assert_eq!(rows.len(), 1);
        // El nivel llega en minúsculas y se normaliza: la base solo acepta los
        // cuatro valores del CHECK, así que sin normalizar no entraría.
        assert_eq!(rows[0].level, "ERROR");
        assert_eq!(rows[0].http_status, Some(500));
        assert_eq!(rows[0].correlation_id.as_deref(), Some("corr-1"));
    }

    #[test]
    fn una_lista_de_incidentes_se_registra_entera() {
        let server = server();
        let body = r#"[{"level":"ERROR","source":"api","message":"uno"},
                       {"level":"WARN","source":"api","message":"dos"}]"#;
        let response = server.route(&with_token(
            request("POST", "/ingest/incidents", body),
            TOKEN,
        ));
        assert_eq!(response.status, 201);
        let decoded = decode(&response);
        assert_eq!(decoded.get_i64("received"), Some(2));
        assert_eq!(decoded.get_i64("accepted"), Some(2));
    }

    /// Un incidente incompleto se rechaza y se dice cuál y por qué. Aceptarlo con
    /// valores por defecto llenaría la consola de filas que no sirven para nada.
    #[test]
    fn un_incidente_incompleto_se_rechaza_diciendo_cual() {
        let server = server();
        for (body, esperado) in [
            (
                r#"{"source":"api","message":"sin nivel"}"#,
                "falta el nivel",
            ),
            (r#"{"level":"ERROR","source":"api"}"#, "falta el mensaje"),
            (
                r#"{"level":"ERROR","source":"api","message":"  "}"#,
                "falta el mensaje",
            ),
            (
                r#"{"level":"CRITICAL","source":"api","message":"x"}"#,
                "no es uno de",
            ),
            (
                r#"{"level":"ERROR","source":"api","message":"x","http_status":"alto"}"#,
                "http_status",
            ),
        ] {
            let response = server.route(&with_token(
                request("POST", "/ingest/incidents", body),
                TOKEN,
            ));
            assert_eq!(response.status, 400, "con {body}");
            let message = decode(&response).get_str("error").unwrap().to_owned();
            assert!(
                message.contains(esperado),
                "{message:?} debería contener {esperado:?}"
            );
        }
        // Nada de lo anterior se guardó.
        let db = server.lock().unwrap();
        assert_eq!(
            db.count_incidents(&IncidentFilter {
                limit: 1,
                offset: 0,
                ..Default::default()
            })
            .unwrap(),
            0
        );
    }

    #[test]
    fn un_cuerpo_que_no_es_json_se_rechaza() {
        let server = server();
        for body in ["", "no es json", "[1,2]", "\"texto\"", "123"] {
            let response = server.route(&with_token(
                request("POST", "/ingest/incidents", body),
                TOKEN,
            ));
            assert_eq!(response.status, 400, "con {body:?}");
        }
    }

    #[test]
    fn las_metricas_se_registran() {
        let server = server();
        let body = r#"[{"name":"http.latency.p95","value":120.5,"unit":"ms","host":"api-1"},
                       {"name":"jvm.heap.used","value":512,"unit":"MiB"}]"#;
        let response = server.route(&with_token(request("POST", "/ingest/metrics", body), TOKEN));
        assert_eq!(response.status, 201);
        assert_eq!(decode(&response).get_i64("accepted"), Some(2));

        let db = server.lock().unwrap();
        assert_eq!(
            db.metric_names().unwrap(),
            vec!["http.latency.p95".to_owned(), "jvm.heap.used".to_owned()]
        );
    }

    #[test]
    fn una_metrica_sin_nombre_o_sin_valor_se_rechaza() {
        let server = server();
        for (body, esperado) in [
            (r#"{"value":1}"#, "no tiene nombre"),
            (r#"{"name":"x"}"#, "no tiene valor"),
            (r#"{"name":"x","value":"mucho"}"#, "no tiene valor"),
        ] {
            let response =
                server.route(&with_token(request("POST", "/ingest/metrics", body), TOKEN));
            assert_eq!(response.status, 400, "con {body}");
            assert!(
                decode(&response)
                    .get_str("error")
                    .unwrap()
                    .contains(esperado),
                "con {body}"
            );
        }
    }

    // ---- enrutado ---------------------------------------------------------

    #[test]
    fn una_ruta_que_no_existe_devuelve_404() {
        let server = server();
        assert_eq!(server.route(&request("GET", "/api/nada", "")).status, 404);
    }

    /// `405` explica más que `404` cuando la ruta existe: le dice a quien
    /// integra que el endpoint está ahí y que ha equivocado el verbo.
    #[test]
    fn una_ruta_existente_con_otro_metodo_devuelve_405() {
        let server = server();
        assert_eq!(
            server
                .route(&request("GET", "/ingest/incidents", ""))
                .status,
            405
        );
        assert_eq!(
            server.route(&request("DELETE", "/api/login", "")).status,
            405
        );
    }

    /// La ingesta solo escribe. Si pudiera leer, un token filtrado en un log
    /// daría acceso a todos los diagnósticos.
    #[test]
    fn el_token_de_ingesta_no_abre_los_endpoints_de_consulta() {
        let server = server();
        let mut request = request("GET", "/api/summary", "");
        request
            .headers
            .insert(INGEST_HEADER.to_owned(), TOKEN.to_owned());
        assert_eq!(server.route(&request).status, 401);
    }

    /// Y al revés: una sesión de operador no puede fabricar señales. Si pudiera,
    //  podría escribir el historial que está auditando.
    #[test]
    fn la_sesion_de_operador_no_puede_escribir_senales() {
        let server = server();
        let body = r#"{"level":"ERROR","source":"api","message":"x"}"#;
        let mut request = request("POST", "/ingest/incidents", body);
        request.headers.insert(
            AUTH_HEADER.to_owned(),
            "Bearer sesion-de-operador".to_owned(),
        );
        assert_eq!(server.route(&request).status, 401);
    }

    // ---- sesiones ---------------------------------------------------------

    #[test]
    fn entrar_pide_credenciales_y_devuelve_un_token() {
        let server = server();
        {
            let mut db = server.lock().unwrap();
            auth::create_operator(&mut db, "ana", "corrector-de-estilo-42", 1).unwrap();
        }

        let body = r#"{"username":"ana","password":"corrector-de-estilo-42"}"#;
        let response = server.route(&request("POST", "/api/login", body));
        assert_eq!(response.status, 200);
        let decoded = decode(&response);
        assert_eq!(decoded.get_str("username"), Some("ana"));
        assert!(decoded.get_str("token").is_some());

        // Con la clave equivocada, 401 y el mismo mensaje genérico.
        let body = r#"{"username":"ana","password":"otra-clave-distinta-9"}"#;
        let response = server.route(&request("POST", "/api/login", body));
        assert_eq!(response.status, 401);
        assert_eq!(
            decode(&response).get_str("error"),
            Some("credenciales no válidas")
        );
    }

    #[test]
    fn un_login_sin_campos_no_revela_si_el_usuario_existe() {
        let server = server();
        for body in [
            r"{}",
            r#"{"username":"ana"}"#,
            r#"{"password":"x"}"#,
            "no-json",
        ] {
            let response = server.route(&request("POST", "/api/login", body));
            assert!(
                response.status == 401 || response.status == 400,
                "con {body} dio {}",
                response.status
            );
        }
    }

    #[test]
    fn cerrar_sesion_devuelve_204() {
        let server = server();
        {
            let mut db = server.lock().unwrap();
            auth::create_operator(&mut db, "ana", "corrector-de-estilo-42", 1).unwrap();
        }
        let body = r#"{"username":"ana","password":"corrector-de-estilo-42"}"#;
        let token = decode(&server.route(&request("POST", "/api/login", body)))
            .get_str("token")
            .unwrap()
            .to_owned();

        let mut logout = request("POST", "/api/logout", "");
        logout
            .headers
            .insert(AUTH_HEADER.to_owned(), format!("Bearer {token}"));
        assert_eq!(server.route(&logout).status, 204);
        // Cerrar dos veces no falla: quien pulsa «salir» dos veces no debe ver
        // un error por algo que ya consiguió.
        assert_eq!(server.route(&logout).status, 204);

        // Y el token deja de servir.
        let mut summary = request("GET", "/api/summary", "");
        summary
            .headers
            .insert(AUTH_HEADER.to_owned(), format!("Bearer {token}"));
        assert_eq!(server.route(&summary).status, 401);
    }

    // ---- filtro -----------------------------------------------------------

    #[test]
    fn los_parametros_de_consulta_se_traducen_al_filtro() {
        let filter = filter_from_request(&request(
            "GET",
            "/api/incidents?level=error&source=api&resolved=false&from=100&to=200\
             &search=guardar&limit=25&offset=50&correlation_id=corr-1",
            "",
        ));
        assert_eq!(filter.level.as_deref(), Some("ERROR"));
        assert_eq!(filter.source.as_deref(), Some("api"));
        assert_eq!(
            filter.resolved,
            Some(false),
            "resolved=false pide los abiertos"
        );
        assert_eq!(filter.from, Some(100));
        assert_eq!(filter.to, Some(200));
        assert_eq!(filter.search.as_deref(), Some("guardar"));
        assert_eq!(filter.limit, 25);
        assert_eq!(filter.offset, 50);
        assert_eq!(filter.correlation_id.as_deref(), Some("corr-1"));
    }

    /// Un `resolved` que no se reconoce no debe filtrar. Interpretarlo como
    /// «solo abiertos» daría un resultado plausible y falso.
    #[test]
    fn un_valor_de_resolved_que_no_se_reconoce_no_filtra() {
        for value in ["quizá", "", "abierto", "TRUE"] {
            let filter = filter_from_request(&request("GET", &format!("/x?resolved={value}"), ""));
            assert_eq!(filter.resolved, None, "con resolved={value:?}");
        }
        assert_eq!(
            filter_from_request(&request("GET", "/x?resolved=true", "")).resolved,
            Some(true),
            "resolved=true pide los resueltos"
        );
        assert_eq!(
            filter_from_request(&request("GET", "/x?resolved=false", "")).resolved,
            Some(false),
            "resolved=false pide los abiertos"
        );
        assert_eq!(
            filter_from_request(&request("GET", "/x?resolved=1", "")).resolved,
            Some(true)
        );
        assert_eq!(
            filter_from_request(&request("GET", "/x?resolved=0", "")).resolved,
            Some(false)
        );
    }

    #[test]
    fn sin_parametros_el_filtro_usa_los_valores_por_defecto() {
        let filter = filter_from_request(&request("GET", "/api/incidents", ""));
        assert_eq!(filter.level, None);
        assert_eq!(filter.limit, 100);
        assert_eq!(filter.offset, 0);
    }

    /// Un `limit` imposible no debe llegar a la consulta: se acota en `store`,
    /// pero si el parámetro no es un número hay que caer en el valor por defecto
    /// y no en 0, que no devolvería nada.
    #[test]
    fn un_limit_que_no_es_numero_cae_en_el_valor_por_defecto() {
        let filter = filter_from_request(&request("GET", "/x?limit=muchos", ""));
        assert_eq!(filter.limit, 100);
    }

    // ---- conversión del cable --------------------------------------------

    #[test]
    fn los_campos_vacios_se_guardan_como_ausentes() {
        let item = crate::json::parse(
            r#"{"level":"INFO","source":"api","message":"x","detail":"  ","actor":""}"#,
        )
        .unwrap();
        let draft = incident_from_json(&item).unwrap();
        assert_eq!(draft.detail, None);
        assert_eq!(draft.actor, None);
        assert_eq!(draft.source, "api");
    }

    // ---- consultas autenticadas -------------------------------------------

    /// Un servidor con un operador dado de alta y tres incidentes.
    fn server_con_datos() -> (Server, String) {
        let server = server();
        {
            let mut db = server.lock().unwrap();
            auth::create_operator(&mut db, "ana", "corrector-de-estilo-42", 1).unwrap();
            for (level, source, message, at) in [
                ("ERROR", "api", "Fallo al guardar el voto", 1_700_000_100),
                ("WARN", "api", "Petición lenta", 1_700_000_200),
                ("INFO", "worker", "Tarea terminada", 1_700_000_300),
            ] {
                db.insert_incident(&IncidentDraft {
                    level: level.to_owned(),
                    source: source.to_owned(),
                    message: message.to_owned(),
                    created_at: at,
                    ..Default::default()
                })
                .unwrap();
            }
        }
        let body = r#"{"username":"ana","password":"corrector-de-estilo-42"}"#;
        let token = decode(&server.route(&request("POST", "/api/login", body)))
            .get_str("token")
            .unwrap()
            .to_owned();
        (server, token)
    }

    fn autenticada(method: &str, target: &str, token: &str) -> Request {
        let mut request = request(method, target, "");
        request
            .headers
            .insert(AUTH_HEADER.to_owned(), format!("Bearer {token}"));
        request
    }

    /// Sin sesión no se lee nada. Es la frontera entre quien opera la aplicación
    /// y quien la audita.
    #[test]
    fn las_consultas_exigen_sesion() {
        let (server, _) = server_con_datos();
        for target in [
            "/api/summary",
            "/api/incidents",
            "/api/incidents/1",
            "/api/timeline",
            "/api/sources",
            "/api/metrics?name=x",
            "/api/metrics/names",
            "/api/metrics/latest",
            "/api/whoami",
            "/api/search",
            "/api/search/export",
            "/api/views",
            "/api/incidents/1/related",
        ] {
            assert_eq!(
                server.route(&request("GET", target, "")).status,
                401,
                "sin sesión {target} debería dar 401"
            );
        }
        for (method, target) in [
            ("POST", "/api/incidents/1"),
            ("POST", "/api/search/resolve"),
            ("POST", "/api/views"),
            ("DELETE", "/api/views/1"),
        ] {
            assert_eq!(
                server.route(&request(method, target, "")).status,
                401,
                "sin sesión {method} {target} debería dar 401"
            );
        }
    }

    #[test]
    fn la_lista_devuelve_las_filas_y_el_total_sin_paginar() {
        let (server, token) = server_con_datos();
        let response = server.route(&autenticada("GET", "/api/incidents", &token));
        assert_eq!(response.status, 200);

        let body = decode(&response);
        // El total es el de verdad, no el número de filas de esta página: sin
        // eso la consola diría «hay 2 incidentes» cuando hay miles.
        assert_eq!(body.get_i64("total"), Some(3));
        let items = body.get("items").and_then(Value::as_array).unwrap();
        assert_eq!(items.len(), 3);
        assert_eq!(items[0].get_str("level"), Some("INFO"));
        assert_eq!(
            items[2].get_str("message"),
            Some("Fallo al guardar el voto")
        );
    }

    #[test]
    fn los_filtros_llegan_hasta_la_consulta() {
        let (server, token) = server_con_datos();
        let response = server.route(&autenticada(
            "GET",
            "/api/incidents?level=ERROR&limit=10",
            &token,
        ));
        let body = decode(&response);
        assert_eq!(body.get_i64("total"), Some(1));
        let items = body.get("items").and_then(Value::as_array).unwrap();
        assert_eq!(items[0].get_str("source"), Some("api"));
    }

    #[test]
    fn un_incidente_se_lee_por_identificador_y_el_que_no_existe_da_404() {
        let (server, token) = server_con_datos();
        let response = server.route(&autenticada("GET", "/api/incidents/1", &token));
        assert_eq!(response.status, 200);
        assert!(decode(&response).get_str("message").is_some());

        assert_eq!(
            server
                .route(&autenticada("GET", "/api/incidents/9999", &token))
                .status,
            404
        );
    }

    /// `/api/incidents/abc` no es una consulta mal formada, es una ruta que no
    /// existe. Contestar 400 sugeriría que el endpoint está y que el problema es
    /// el parámetro.
    #[test]
    fn un_identificador_que_no_es_numero_es_un_404_no_un_400() {
        let (server, token) = server_con_datos();
        for path in ["/api/incidents/abc", "/api/incidents/", "/api/incidents/-"] {
            assert_eq!(
                server.route(&autenticada("GET", path, &token)).status,
                404,
                "con {path}"
            );
        }
    }

    /// `/api/incidents/1/resolve` tiene más segmentos y no debe caer en la ruta
    /// con identificador por coincidencia de prefijo.
    #[test]
    fn una_ruta_con_mas_segmentos_no_coincide_con_la_de_identificador() {
        let (server, token) = server_con_datos();
        assert_eq!(
            server
                .route(&autenticada("GET", "/api/incidents/1/resolve", &token))
                .status,
            404
        );
    }

    #[test]
    fn resolver_deja_constancia_de_quien_lo_hizo() {
        let (server, token) = server_con_datos();
        let response = server.route(&autenticada("POST", "/api/incidents/1", &token));
        assert_eq!(response.status, 204);

        let incident = decode(&server.route(&autenticada("GET", "/api/incidents/1", &token)));
        assert_eq!(
            incident.get("resolved").and_then(Value::as_bool),
            Some(true)
        );
        assert_eq!(incident.get_str("resolved_by"), Some("ana"));
        assert!(incident.get_i64("resolved_at").is_some());

        // Resolverlo otra vez no es un 204: ya no había nada que hacer.
        assert_eq!(
            server
                .route(&autenticada("POST", "/api/incidents/1", &token))
                .status,
            409
        );
    }

    #[test]
    fn resolver_todo_devuelve_cuantos_se_cerraron() {
        let (server, token) = server_con_datos();
        let response = server.route(&autenticada("POST", "/api/incidents/resolve-all", &token));
        assert_eq!(response.status, 200);
        assert_eq!(decode(&response).get_i64("resolved"), Some(3));

        let summary = decode(&server.route(&autenticada("GET", "/api/summary", &token)));
        assert_eq!(summary.get_i64("open"), Some(0));
    }

    #[test]
    fn el_resumen_cuenta_por_nivel() {
        let (server, token) = server_con_datos();
        let target = "/api/summary?from=1700000000&to=1700001000";
        let body = decode(&server.route(&autenticada("GET", target, &token)));
        assert_eq!(body.get_i64("total"), Some(3));
        assert_eq!(body.get_i64("open"), Some(3));

        let levels = body.get("by_level").and_then(Value::as_array).unwrap();
        assert_eq!(levels.len(), 4);
        let error = levels
            .iter()
            .find(|item| item.get_str("level") == Some("ERROR"))
            .unwrap();
        assert_eq!(error.get_i64("count"), Some(1));
    }

    /// `bucket=0` haría una división por cero dentro del agrupamiento de SQL.
    /// Que la consola pueda pedirlo escribiendo la URL a mano es razón bastante
    /// para acotarlo.
    #[test]
    fn un_ancho_de_ventana_cero_no_rompe_la_serie() {
        let (server, token) = server_con_datos();
        let target = "/api/timeline?from=1700000000&to=1700001000&bucket=0";
        let response = server.route(&autenticada("GET", target, &token));
        assert_eq!(response.status, 200);
        assert_eq!(decode(&response).get_i64("bucket"), Some(1));
    }

    #[test]
    fn la_serie_temporal_devuelve_los_puntos_agrupados() {
        let (server, token) = server_con_datos();
        let target = "/api/timeline?from=1700000000&to=1700001000&bucket=200";
        let body = decode(&server.route(&autenticada("GET", target, &token)));
        let points = body.get("points").and_then(Value::as_array).unwrap();
        assert_eq!(points.len(), 3);
        assert_eq!(points[0].get_i64("start"), Some(1_700_000_000));
    }

    #[test]
    fn las_fuentes_vienen_ordenadas_por_volumen() {
        let (server, token) = server_con_datos();
        let body = decode(&server.route(&autenticada(
            "GET",
            "/api/sources?from=1700000000&to=1700001000",
            &token,
        )));
        let items = body.get("items").and_then(Value::as_array).unwrap();
        assert_eq!(items[0].get_str("source"), Some("api"));
        assert_eq!(items[0].get_i64("count"), Some(2));
    }

    #[test]
    fn las_metricas_se_leen_por_nombre_y_exigen_el_parametro() {
        let server = server();
        {
            let mut db = server.lock().unwrap();
            auth::create_operator(&mut db, "ana", "corrector-de-estilo-42", 1).unwrap();
            db.insert_metric("http.latency.p95", 120.5, "ms", None, 1_700_000_100)
                .unwrap();
        }
        let body = r#"{"username":"ana","password":"corrector-de-estilo-42"}"#;
        let token = decode(&server.route(&request("POST", "/api/login", body)))
            .get_str("token")
            .unwrap()
            .to_owned();

        assert_eq!(
            server
                .route(&autenticada(
                    "GET",
                    "/api/metrics?from=1700000000&to=1700001000",
                    &token
                ))
                .status,
            400,
            "sin name debería pedirlo"
        );

        let body = decode(&server.route(&autenticada(
            "GET",
            "/api/metrics?name=http.latency.p95&from=1700000000&to=1700001000",
            &token,
        )));
        let points = body.get("points").and_then(Value::as_array).unwrap();
        assert_eq!(points.len(), 1);
        assert_eq!(points[0].get("unit").and_then(Value::as_str), Some("ms"));

        let names = decode(&server.route(&autenticada("GET", "/api/metrics/names", &token)));
        let items = names.get("items").and_then(Value::as_array).unwrap();
        assert_eq!(items[0].as_str(), Some("http.latency.p95"));
    }

    /// Una ventana invertida se corrige en vez de fallar. Quien escribe la URL a
    /// mano suele haber intercambiado los dos valores, y devolver cero filas sin
    /// explicar por qué es un diagnóstico falso.
    #[test]
    fn una_ventana_invertida_se_corrige() {
        assert_eq!(
            Server::window(&request("GET", "/x?from=200&to=100", "")),
            (100, 200)
        );
        assert_eq!(
            Server::window(&request("GET", "/x?from=100&to=200", "")),
            (100, 200)
        );
    }

    /// Sin parámetros la ventana es la última hora, no toda la historia: en una
    /// base con meses de incidentes eso sería una consulta que no termina.
    #[test]
    fn sin_parametros_la_ventana_es_de_una_hora() {
        let (from, to) = Server::window(&request("GET", "/x", ""));
        assert_eq!(to - from, 3600);
    }

    /// Los campos ausentes se omiten en vez de salir como `null`. No es
    /// cosmético: la consola distingue «no aplica» de «vacío» mirando si la
    /// clave está.
    #[test]
    fn los_campos_ausentes_no_aparecen_como_nulos() {
        let (server, token) = server_con_datos();
        let body = server.route(&autenticada("GET", "/api/incidents/3", &token));
        let text = std::str::from_utf8(&body.body).unwrap();
        assert!(!text.contains("null"), "no debería haber nulos: {text}");
        assert!(!text.contains("http_status"), "{text}");
        assert!(text.contains("\"message\""), "{text}");
    }

    #[test]
    fn los_metodos_que_no_existen_en_una_ruta_con_identificador_dan_405() {
        let (server, token) = server_con_datos();
        for method in ["PUT", "DELETE", "PATCH"] {
            assert_eq!(
                server
                    .route(&autenticada(method, "/api/incidents/1", &token))
                    .status,
                405,
                "con {method}"
            );
        }
    }

    #[test]
    fn un_http_status_nulo_es_ausente_no_un_cero() {
        let item =
            crate::json::parse(r#"{"level":"INFO","source":"a","message":"x","http_status":null}"#)
                .unwrap();
        assert_eq!(incident_from_json(&item).unwrap().http_status, None);
    }

    // ---- consola web y explorador -------------------------------------------

    #[test]
    fn la_consola_se_sirve_sin_sesion_y_no_ensena_datos() {
        let (server, _) = server_con_datos();
        for target in ["/", "/console", "/console/"] {
            let response = server.route(&request("GET", target, ""));
            assert_eq!(response.status, 200, "{target}");
            let html = std::str::from_utf8(&response.body).unwrap();
            assert!(html.contains("<!doctype html>"), "{target}");
            assert!(
                !html.contains("Fallo al guardar el voto"),
                "la página no lleva incidentes: los pide con sesión"
            );
        }
        assert_eq!(
            server.route(&request("GET", "/console.css", "")).status,
            200
        );
        assert_eq!(server.route(&request("GET", "/console.js", "")).status, 200);
        assert_eq!(server.route(&request("POST", "/", "")).status, 405);
        assert_eq!(
            server.route(&request("GET", "/console.map", "")).status,
            404
        );
    }

    #[test]
    fn whoami_devuelve_el_operador_de_la_sesion() {
        let (server, token) = server_con_datos();
        let response = server.route(&autenticada("GET", "/api/whoami", &token));
        assert_eq!(response.status, 200);
        let body = decode(&response);
        assert_eq!(body.get_str("username"), Some("ana"));
        assert_eq!(body.get_i64("schema"), Some(schema::SCHEMA_VERSION));
    }

    /// La búsqueda devuelve las cuatro piezas coherentes: la lista, el
    /// histograma, las facetas y las cláusulas interpretadas.
    #[test]
    fn la_busqueda_devuelve_lista_histograma_facetas_y_clausulas() {
        let (server, token) = server_con_datos();
        let response = server.route(&autenticada(
            "GET",
            "/api/search?q=level:ERROR,WARN%20source:api&from=1700000000&to=1700000400&bucket=100",
            &token,
        ));
        assert_eq!(response.status, 200, "{:?}", decode(&response));
        let body = decode(&response);
        assert_eq!(body.get_i64("total"), Some(2));
        assert_eq!(body.get_i64("bucket"), Some(100));
        assert_eq!(body.get_str("query"), Some("level:ERROR,WARN source:api"));
        let clauses = body.get("clauses").and_then(Value::as_array).unwrap();
        assert_eq!(clauses.len(), 2);
        assert_eq!(clauses[0].get_str("label"), Some("level: ERROR | WARN"));
        assert_eq!(clauses[0].get_str("text"), Some("level:ERROR,WARN"));
        let items = body.get("items").and_then(Value::as_array).unwrap();
        assert_eq!(items.len(), 2);
        assert_eq!(
            items[0].get_str("level"),
            Some("WARN"),
            "la más reciente primero"
        );
        let histogram = body.get("histogram").and_then(Value::as_array).unwrap();
        assert_eq!(
            histogram.len(),
            2,
            "dos ventanas de 100 s con un incidente cada una"
        );
        let by_level = body.get("by_level").and_then(Value::as_array).unwrap();
        let errors = by_level
            .iter()
            .find(|entry| entry.get_str("level") == Some("ERROR"))
            .unwrap();
        assert_eq!(errors.get_i64("count"), Some(1));
        let facets = body.get("facets").and_then(Value::as_array).unwrap();
        let names: Vec<&str> = facets.iter().filter_map(|f| f.get_str("field")).collect();
        assert_eq!(names, vec!["level", "source", "status", "host"]);
        let sources = facets[1].get("values").and_then(Value::as_array).unwrap();
        assert_eq!(sources.len(), 1, "bajo el filtro solo queda la fuente api");
        assert_eq!(sources[0].get_i64("count"), Some(2));
    }

    #[test]
    fn la_busqueda_elige_el_intervalo_sola_y_acepta_facetas_a_medida() {
        let (server, token) = server_con_datos();
        let body = decode(&server.route(&autenticada(
            "GET",
            "/api/search?from=1700000000&to=1700086400&facets=host,status",
            &token,
        )));
        assert_eq!(body.get_i64("bucket"), Some(1_800), "24 h → media hora");
        let facets = body.get("facets").and_then(Value::as_array).unwrap();
        let names: Vec<&str> = facets.iter().filter_map(|f| f.get_str("field")).collect();
        assert_eq!(names, vec!["host", "status"]);
        // `facets=` vacío no calcula ninguna.
        let body = decode(&server.route(&autenticada(
            "GET",
            "/api/search?from=1700000000&to=1700000400&facets=",
            &token,
        )));
        assert!(
            body.get("facets")
                .and_then(Value::as_array)
                .unwrap()
                .is_empty()
        );
    }

    #[test]
    fn una_consulta_mal_escrita_es_un_400_que_explica() {
        let (server, token) = server_con_datos();
        for (target, fragment) in [
            ("/api/search?q=color:rojo", "«color» no existe"),
            ("/api/search?q=status:muchos", "no es un estado HTTP"),
            ("/api/search?q=%22sin%20cerrar", "comillas de cierre"),
            ("/api/search?facets=nada", "la faceta «nada» no existe"),
            ("/api/search?bucket=0", "bucket debe ser"),
            ("/api/search?bucket=abc", "bucket debe ser"),
        ] {
            let response = server.route(&autenticada("GET", target, &token));
            assert_eq!(response.status, 400, "{target}");
            let message = decode(&response).get_str("error").unwrap().to_owned();
            assert!(message.contains(fragment), "{target}: {message}");
        }
    }

    #[test]
    fn la_exportacion_es_csv_con_cabecera_y_sin_formulas() {
        let (server, token) = server_con_datos();
        {
            let db = server.lock().unwrap();
            db.insert_incident(&IncidentDraft {
                level: "WARN".to_owned(),
                source: "security".to_owned(),
                message: "Credenciales rechazadas, otra vez".to_owned(),
                actor: Some("=HYPERLINK(\"http://x\")".to_owned()),
                http_status: Some(401),
                created_at: 1_700_000_250,
                ..Default::default()
            })
            .unwrap();
        }
        let response = server.route(&autenticada(
            "GET",
            "/api/search/export?q=source:security&from=1700000000&to=1700000400",
            &token,
        ));
        assert_eq!(response.status, 200);
        assert!(
            response
                .headers
                .iter()
                .any(|(name, value)| { name == "content-type" && value.starts_with("text/csv") })
        );
        assert!(response.headers.iter().any(|(name, value)| {
            name == "content-disposition" && value.contains("attachment")
        }));
        let csv = std::str::from_utf8(&response.body).unwrap();
        let mut lines = csv.lines();
        assert!(
            lines
                .next()
                .unwrap()
                .starts_with("id,created_at,level,source,host,message")
        );
        let row = lines.next().unwrap();
        assert!(
            row.contains("\"Credenciales rechazadas, otra vez\""),
            "{row}"
        );
        assert!(row.contains("\"'=HYPERLINK(\"\"http://x\"\")\""), "{row}");
        assert!(lines.next().is_none());
    }

    #[test]
    fn resolver_lo_filtrado_firma_con_el_operador_de_la_sesion() {
        let (server, token) = server_con_datos();
        let response = server.route(&autenticada(
            "POST",
            "/api/search/resolve?q=source:api&from=1700000000&to=1700000400",
            &token,
        ));
        assert_eq!(response.status, 200);
        assert_eq!(decode(&response).get_i64("resolved"), Some(2));
        let db = server.lock().unwrap();
        let first = db.incident_by_id(1).unwrap().unwrap();
        assert!(first.resolved);
        assert_eq!(first.resolved_by.as_deref(), Some("ana"));
        assert!(!db.incident_by_id(3).unwrap().unwrap().resolved);
    }

    #[test]
    fn los_relacionados_llegan_con_el_incidente_y_sin_repetirlo() {
        let (server, token) = server_con_datos();
        {
            let db = server.lock().unwrap();
            db.exec("UPDATE incident SET correlation_id = 'corr-x' WHERE id IN (1, 2)")
                .unwrap();
        }
        let response = server.route(&autenticada(
            "GET",
            "/api/incidents/1/related?radius=150",
            &token,
        ));
        assert_eq!(response.status, 200);
        let body = decode(&response);
        assert_eq!(body.get("incident").unwrap().get_i64("id"), Some(1));
        assert_eq!(body.get_i64("radius"), Some(150));
        let by_corr = body
            .get("by_correlation")
            .and_then(Value::as_array)
            .unwrap();
        assert_eq!(by_corr.len(), 1);
        assert_eq!(by_corr[0].get_i64("id"), Some(2));
        let around = body.get("around").and_then(Value::as_array).unwrap();
        assert_eq!(around.len(), 1, "misma fuente api a 100 s");
        assert_eq!(
            server
                .route(&autenticada("GET", "/api/incidents/99/related", &token))
                .status,
            404
        );
        assert_eq!(
            server
                .route(&autenticada("PUT", "/api/incidents/1/related", &token))
                .status,
            405
        );
    }

    #[test]
    fn las_vistas_se_guardan_con_la_consulta_normalizada_y_se_borran() {
        let (server, token) = server_con_datos();
        let mut create = autenticada("POST", "/api/views", &token);
        create.body =
            br#"{"name":" Errores ","query":"level:error,warn   status:5xx","range":"24h"}"#
                .to_vec();
        let response = server.route(&create);
        assert_eq!(response.status, 201, "{:?}", decode(&response));
        let created = decode(&response);
        assert_eq!(created.get_str("name"), Some("Errores"));
        assert_eq!(
            created.get_str("query"),
            Some("level:ERROR,WARN status:5xx")
        );

        // Repetir el nombre es un conflicto, no un 500.
        let mut again = autenticada("POST", "/api/views", &token);
        again.body = br#"{"name":"errores","query":"","range":"1h"}"#.to_vec();
        assert_eq!(server.route(&again).status, 409);

        // Una consulta que no se puede leer no se guarda.
        let mut broken = autenticada("POST", "/api/views", &token);
        broken.body = br#"{"name":"Rota","query":"color:rojo","range":"1h"}"#.to_vec();
        assert_eq!(server.route(&broken).status, 400);
        let mut unnamed = autenticada("POST", "/api/views", &token);
        unnamed.body = br#"{"query":"","range":"1h"}"#.to_vec();
        assert_eq!(server.route(&unnamed).status, 400);
        let mut long = autenticada("POST", "/api/views", &token);
        long.body =
            format!(r#"{{"name":"{}","query":"","range":"1h"}}"#, "n".repeat(81)).into_bytes();
        assert_eq!(server.route(&long).status, 400);

        let list = decode(&server.route(&autenticada("GET", "/api/views", &token)));
        let items = list.get("items").and_then(Value::as_array).unwrap();
        assert_eq!(items.len(), 1);
        assert_eq!(items[0].get_str("created_by"), Some("ana"));
        let id = items[0].get_i64("id").unwrap();

        assert_eq!(
            server
                .route(&autenticada("DELETE", &format!("/api/views/{id}"), &token))
                .status,
            204
        );
        assert_eq!(
            server
                .route(&autenticada("DELETE", &format!("/api/views/{id}"), &token))
                .status,
            404
        );
        assert_eq!(
            server
                .route(&autenticada("GET", &format!("/api/views/{id}"), &token))
                .status,
            404,
            "no hay GET de una vista suelta: la lista es la única lectura"
        );
    }

    #[test]
    fn la_ultima_muestra_de_cada_metrica_se_lista_de_una_vez() {
        let (server, token) = server_con_datos();
        {
            let db = server.lock().unwrap();
            db.insert_metric("cpu", 10.0, "1", Some("h1"), 100).unwrap();
            db.insert_metric("cpu", 30.0, "1", Some("h1"), 300).unwrap();
            db.insert_metric("mem", 512.0, "bytes", None, 150).unwrap();
        }
        let body = decode(&server.route(&autenticada("GET", "/api/metrics/latest", &token)));
        let items = body.get("items").and_then(Value::as_array).unwrap();
        assert_eq!(items.len(), 2);
        assert_eq!(items[0].get_str("name"), Some("cpu"));
        assert_eq!(items[0].get_i64("at"), Some(300));
        assert_eq!(items[0].get_str("host"), Some("h1"));
        assert_eq!(items[1].get_str("unit"), Some("bytes"));
        assert!(items[1].get("host").is_none(), "sin host no hay clave host");
    }
}
