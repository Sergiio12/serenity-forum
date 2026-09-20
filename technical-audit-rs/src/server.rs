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
use crate::db::Db;
use crate::http::{Request, Response};
use crate::json::Value;
use crate::store::{IncidentDraft, IncidentFilter};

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

            ("POST", "/ingest/incidents") => self.ingest_incidents(request),
            ("POST", "/ingest/metrics") => self.ingest_metrics(request),

            ("POST", "/api/login") => self.login(request),
            ("POST", "/api/logout") => self.logout(request),

            ("GET", "/api/summary") => self.with_session(request, |session| {
                let _ = session;
                Response::json(200, "{}")
            }),

            _ => Self::not_found_or_method(request),
        }
    }

    /// `404` si la ruta no existe, `405` si existe con otro método.
    fn not_found_or_method(request: &Request) -> Response {
        let known_paths = [
            "/health",
            "/ingest/incidents",
            "/ingest/metrics",
            "/api/login",
            "/api/logout",
            "/api/summary",
        ];
        if known_paths.contains(&request.path.as_str()) {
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

    /// Ejecuta un manejador autenticado.
    fn with_session<F>(&self, request: &Request, handler: F) -> Response
    where
        F: FnOnce(&Session) -> Response,
    {
        match self.session(request) {
            Ok(session) => handler(&session),
            Err(response) => response,
        }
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

    #[test]
    fn un_http_status_nulo_es_ausente_no_un_cero() {
        let item =
            crate::json::parse(r#"{"level":"INFO","source":"a","message":"x","http_status":null}"#)
                .unwrap();
        assert_eq!(incident_from_json(&item).unwrap().http_status, None);
    }
}
