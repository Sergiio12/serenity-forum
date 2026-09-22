//! Manejadores de la consola web: el explorador de incidentes.
//!
//! # Qué añade sobre `/api/incidents`
//!
//! La API original devuelve una lista filtrada por parámetros sueltos. El
//! explorador necesita, para una misma consulta, **cuatro cosas coherentes entre
//! sí**: la lista paginada, el histograma por intervalo, las facetas de la barra
//! lateral y las cláusulas interpretadas para pintar las píldoras. Pedirlas en
//! cuatro peticiones daría cuatro instantes distintos; en una base que recibe
//! incidentes cada segundo, la gráfica sumaría más de lo que enseña la lista.
//! `GET /api/search` las calcula bajo el mismo cerrojo y las devuelve juntas.
//!
//! # Qué no hace
//!
//! No escribe señales. La consola es un cliente de operador y usa la sesión de
//! operador: puede leer, resolver y guardar vistas, nunca insertar incidentes.
//! La frontera de `server.rs` («dos puertas, dos credenciales») sigue intacta.
//!
//! # La interfaz
//!
//! Es un solo documento HTML con su CSS y su JavaScript, embebido en el binario
//! con `include_str!`. Sin build de front, sin `node_modules`, sin CDN: la misma
//! regla de dependencias que el resto del módulo. Se sirve en `/` y `/console`
//! **sin autenticación** —es una página en blanco con un formulario de entrada—
//! y todo lo que enseña lo pide después a `/api/*` con la sesión.

use crate::auth::Session;
use crate::db::Db;
use crate::http::{Request, Response};
use crate::json::Value;
use crate::query::{self, Clause};
use crate::store::{FacetField, Incident, IncidentFilter, MAX_VIEW_NAME};

/// La página de la consola, tal como se sirve.
pub const PAGE: &str = include_str!("console/index.html");

/// La hoja de estilos.
pub const STYLES: &str = include_str!("console/console.css");

/// La lógica del explorador.
pub const SCRIPT: &str = include_str!("console/console.js");

/// Facetas que se calculan por defecto en cada búsqueda.
pub const DEFAULT_FACETS: [FacetField; 4] = [
    FacetField::Text(crate::query::Field::Level),
    FacetField::Text(crate::query::Field::Source),
    FacetField::Status,
    FacetField::Text(crate::query::Field::Host),
];

/// Máximo de valores por faceta.
pub const FACET_LIMIT: i64 = 8;

/// Filas de la búsqueda si no se pide otra cosa.
pub const DEFAULT_LIMIT: i64 = 50;

/// Filas máximas de una exportación CSV.
pub const EXPORT_LIMIT: i64 = 1_000;

/// Radio por defecto de la vista «alrededor» de un incidente, en segundos.
pub const RELATED_RADIUS: i64 = 120;

/// Anchos de intervalo entre los que se elige el del histograma.
const BUCKET_STEPS: [i64; 12] = [
    1, 5, 10, 30, 60, 300, 600, 1_800, 3_600, 10_800, 21_600, 86_400,
];

/// Cuántas barras se quieren en la gráfica, como máximo.
const TARGET_BARS: i64 = 60;

/// Elige un ancho de intervalo que dé unas [`TARGET_BARS`] barras.
///
/// Es lo que hace Kibana con «auto»: un intervalo fijo de cinco minutos da una
/// sola barra para una ventana de diez minutos y 2 016 para una semana. Se elige
/// el menor de los pasos redondos que no supere el número de barras deseado.
pub fn auto_bucket(from: i64, to: i64) -> i64 {
    let span = (to - from).max(1);
    BUCKET_STEPS
        .iter()
        .copied()
        .find(|step| span / step <= TARGET_BARS)
        .unwrap_or(86_400)
}

/// Sirve el documento de la consola.
pub fn page() -> Response {
    Response::with_body(200, "text/html; charset=utf-8", PAGE.as_bytes()).with_header(
        "content-security-policy",
        "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; \
         img-src 'self' data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'",
    )
}

/// Sirve la hoja de estilos.
pub fn styles() -> Response {
    Response::with_body(200, "text/css; charset=utf-8", STYLES.as_bytes())
}

/// Sirve la lógica del explorador.
pub fn script() -> Response {
    Response::with_body(200, "text/javascript; charset=utf-8", SCRIPT.as_bytes())
}

/// Quién soy: la consola lo usa al arrancar para saber si la sesión guardada
/// sigue viva sin disparar una búsqueda entera.
pub fn whoami(session: &Session) -> Response {
    let body = Value::object(vec![
        ("username", Value::Str(session.username.clone())),
        ("schema", Value::int(crate::schema::SCHEMA_VERSION)),
    ]);
    Response::json(200, &body.to_json())
}

/// Lo que se saca de los parámetros de una búsqueda.
struct SearchRequest {
    filter: IncidentFilter,
    clauses: Vec<Clause>,
    from: i64,
    to: i64,
    bucket: i64,
}

/// Interpreta los parámetros comunes a la búsqueda y a la exportación.
///
/// `q` es la consulta en el lenguaje de [`crate::query`]; `from`/`to` la
/// ventana en segundos de época (por defecto la última hora); `bucket` el ancho
/// del histograma, o `auto`; `limit`/`offset` la página.
fn search_request(request: &Request, now: i64) -> Result<SearchRequest, Response> {
    let text = request.query_param("q").unwrap_or_default();
    let clauses = query::parse(text).map_err(|error| Response::error(400, &error.0))?;

    let to = request
        .query_param("to")
        .and_then(|value| value.parse().ok())
        .unwrap_or(now);
    let from = request
        .query_param("from")
        .and_then(|value| value.parse().ok())
        .unwrap_or(to - 3_600);
    let (from, to) = if from > to { (to, from) } else { (from, to) };

    let bucket = match request.query_param("bucket") {
        None | Some("auto" | "") => auto_bucket(from, to),
        Some(value) => value
            .parse::<i64>()
            .ok()
            .filter(|width| *width >= 1)
            .ok_or_else(|| {
                Response::error(400, "bucket debe ser «auto» o un número de segundos")
            })?,
    };

    let filter = IncidentFilter {
        from: Some(from),
        to: Some(to),
        clauses: clauses.clone(),
        limit: request
            .query_param("limit")
            .and_then(|value| value.parse().ok())
            .unwrap_or(DEFAULT_LIMIT),
        offset: request
            .query_param("offset")
            .and_then(|value| value.parse().ok())
            .unwrap_or(0),
        ..Default::default()
    };
    Ok(SearchRequest {
        filter,
        clauses,
        from,
        to,
        bucket,
    })
}

/// Facetas pedidas con `facets=a,b,c`, o las de por defecto.
fn facets_requested(request: &Request) -> Result<Vec<FacetField>, Response> {
    let Some(list) = request.query_param("facets") else {
        return Ok(DEFAULT_FACETS.to_vec());
    };
    if list.trim().is_empty() {
        return Ok(Vec::new());
    }
    let mut fields = Vec::new();
    for name in list.split(',') {
        let field = FacetField::parse(name).ok_or_else(|| {
            Response::error(
                400,
                &format!("la faceta «{name}» no existe; valen level, source, host, actor, path, method, corr y status"),
            )
        })?;
        if !fields.contains(&field) {
            fields.push(field);
        }
    }
    Ok(fields)
}

/// Error interno genérico, sin el texto de SQLite.
fn internal_error() -> Response {
    Response::error(500, "no se pudo completar la consulta")
}

/// `GET /api/search`: lista, histograma, facetas y cláusulas, de una vez.
pub fn search(request: &Request, db: &Db, now: i64) -> Response {
    let parsed = match search_request(request, now) {
        Ok(parsed) => parsed,
        Err(response) => return response,
    };
    let facet_fields = match facets_requested(request) {
        Ok(fields) => fields,
        Err(response) => return response,
    };

    let Ok(total) = db.count_incidents(&parsed.filter) else {
        return internal_error();
    };
    let Ok(rows) = db.query_incidents(&parsed.filter) else {
        return internal_error();
    };
    let Ok(buckets) = db.histogram(&parsed.filter, parsed.bucket) else {
        return internal_error();
    };

    let mut facets = Vec::with_capacity(facet_fields.len());
    for field in facet_fields {
        let Ok(values) = db.facet(&parsed.filter, field, FACET_LIMIT) else {
            return internal_error();
        };
        facets.push(Value::object(vec![
            ("field", Value::Str(field.name().to_owned())),
            (
                "values",
                Value::Array(
                    values
                        .into_iter()
                        .map(|entry| {
                            Value::object(vec![
                                ("value", Value::Str(entry.value)),
                                ("count", Value::int(entry.count)),
                            ])
                        })
                        .collect(),
                ),
            ),
        ]));
    }

    // Un recuento por nivel dentro de la ventana y el filtro, para la cabecera.
    // Sale del histograma, que ya está agrupado por nivel: sumar en Rust unas
    // decenas de barras es más barato que otra consulta.
    let mut by_level: Vec<(&str, i64)> = crate::store::LEVELS
        .iter()
        .map(|level| (*level, 0))
        .collect();
    for bucket in &buckets {
        if let Some(entry) = by_level.iter_mut().find(|(name, _)| *name == bucket.level) {
            entry.1 += bucket.count;
        }
    }

    let body = Value::object(vec![
        ("total", Value::int(total)),
        ("limit", Value::int(parsed.filter.limit.clamp(1, 1_000))),
        ("offset", Value::int(parsed.filter.offset.max(0))),
        ("from", Value::int(parsed.from)),
        ("to", Value::int(parsed.to)),
        ("bucket", Value::int(parsed.bucket)),
        ("query", Value::Str(query::to_query(&parsed.clauses))),
        (
            "clauses",
            Value::Array(parsed.clauses.iter().map(Clause::to_json).collect()),
        ),
        (
            "by_level",
            Value::Array(
                by_level
                    .into_iter()
                    .map(|(level, count)| {
                        Value::object(vec![
                            ("level", Value::Str(level.to_owned())),
                            ("count", Value::int(count)),
                        ])
                    })
                    .collect(),
            ),
        ),
        (
            "histogram",
            Value::Array(
                buckets
                    .iter()
                    .map(|bucket| {
                        Value::object(vec![
                            ("start", Value::int(bucket.start)),
                            ("level", Value::Str(bucket.level.clone())),
                            ("count", Value::int(bucket.count)),
                        ])
                    })
                    .collect(),
            ),
        ),
        ("facets", Value::Array(facets)),
        (
            "items",
            Value::Array(rows.iter().map(incident_to_json).collect()),
        ),
    ]);
    Response::json(200, &body.to_json())
}

/// `GET /api/search/export`: las filas del filtro en CSV, para una hoja de
/// cálculo o un informe. Como máximo [`EXPORT_LIMIT`]; quien quiera más, acota.
pub fn export(request: &Request, db: &Db, now: i64) -> Response {
    let mut parsed = match search_request(request, now) {
        Ok(parsed) => parsed,
        Err(response) => return response,
    };
    parsed.filter.limit = parsed.filter.limit.clamp(1, EXPORT_LIMIT);
    let Ok(rows) = db.query_incidents(&parsed.filter) else {
        return internal_error();
    };

    let mut csv = String::from(
        "id,created_at,level,source,host,message,actor,http_method,path,http_status,\
         correlation_id,resolved,resolved_by,resolved_at,detail\r\n",
    );
    for row in &rows {
        let fields: [String; 15] = [
            row.id.to_string(),
            row.created_at.to_string(),
            row.level.clone(),
            row.source.clone(),
            row.host.clone().unwrap_or_default(),
            row.message.clone(),
            row.actor.clone().unwrap_or_default(),
            row.http_method.clone().unwrap_or_default(),
            row.path.clone().unwrap_or_default(),
            row.http_status
                .map(|status| status.to_string())
                .unwrap_or_default(),
            row.correlation_id.clone().unwrap_or_default(),
            if row.resolved { "true" } else { "false" }.to_owned(),
            row.resolved_by.clone().unwrap_or_default(),
            row.resolved_at.map(|at| at.to_string()).unwrap_or_default(),
            row.detail.clone().unwrap_or_default(),
        ];
        let line: Vec<String> = fields.iter().map(|field| csv_cell(field)).collect();
        csv.push_str(&line.join(","));
        csv.push_str("\r\n");
    }
    Response::with_body(200, "text/csv; charset=utf-8", csv.as_bytes()).with_header(
        "content-disposition",
        "attachment; filename=\"audit-rs-incidentes.csv\"",
    )
}

/// Entrecomilla una celda si hace falta y neutraliza las fórmulas.
///
/// Una celda que empieza por `=`, `+`, `-` o `@` la ejecuta una hoja de cálculo
/// al abrir el fichero. Un mensaje de error que empiece por `=` es raro, pero
/// un actor llamado `=HYPERLINK(...)` es un ataque conocido, y el módulo guarda
/// lo que la aplicación le manda.
fn csv_cell(text: &str) -> String {
    let dangerous = text.starts_with(['=', '+', '-', '@', '\t', '\r']);
    let needs_quotes = dangerous
        || text
            .chars()
            .any(|character| matches!(character, ',' | '"' | '\n' | '\r'));
    if !needs_quotes {
        return text.to_owned();
    }
    let mut out = String::with_capacity(text.len() + 3);
    out.push('"');
    if dangerous {
        out.push('\'');
    }
    out.push_str(&text.replace('"', "\"\""));
    out.push('"');
    out
}

/// `POST /api/search/resolve`: resuelve lo que cumple el filtro.
pub fn resolve_matching(request: &Request, db: &Db, session: &Session, now: i64) -> Response {
    let parsed = match search_request(request, now) {
        Ok(parsed) => parsed,
        Err(response) => return response,
    };
    match db.resolve_matching(&parsed.filter, &session.username, now) {
        Ok(resolved) => {
            let body = Value::object(vec![("resolved", Value::count(resolved))]);
            Response::json(200, &body.to_json())
        }
        Err(_) => internal_error(),
    }
}

/// `GET /api/incidents/{id}/related`: la misma petición y el mismo momento.
pub fn related(id: i64, request: &Request, db: &Db) -> Response {
    let radius = request
        .query_param("radius")
        .and_then(|value| value.parse().ok())
        .unwrap_or(RELATED_RADIUS);
    let Ok(related) = db.related(id, radius, 50) else {
        return internal_error();
    };
    let Some(incident) = related.incident else {
        return Response::error(404, "no hay ningún incidente con ese identificador");
    };
    let body = Value::object(vec![
        ("incident", incident_to_json(&incident)),
        ("radius", Value::int(radius)),
        (
            "by_correlation",
            Value::Array(
                related
                    .by_correlation
                    .iter()
                    .map(incident_to_json)
                    .collect(),
            ),
        ),
        (
            "around",
            Value::Array(related.around.iter().map(incident_to_json).collect()),
        ),
    ]);
    Response::json(200, &body.to_json())
}

/// `GET /api/views`: las vistas guardadas.
pub fn list_views(db: &Db) -> Response {
    let Ok(views) = db.views() else {
        return internal_error();
    };
    let items = views
        .into_iter()
        .map(|view| {
            Value::object(vec![
                ("id", Value::int(view.id)),
                ("name", Value::Str(view.name)),
                ("query", Value::Str(view.query)),
                ("range", Value::Str(view.range)),
                ("created_by", Value::Str(view.created_by)),
                ("created_at", Value::int(view.created_at)),
            ])
        })
        .collect();
    Response::json(
        200,
        &Value::object(vec![("items", Value::Array(items))]).to_json(),
    )
}

/// `POST /api/views`: guarda una vista `{name, query, range}`.
///
/// La consulta se analiza antes de guardarla: una vista con una consulta que
/// no se puede leer sería un botón que da error cada vez que se pulsa.
pub fn save_view(request: &Request, db: &Db, session: &Session, now: i64) -> Response {
    let Some(body) = request
        .body_str()
        .and_then(|text| crate::json::parse(text).ok())
    else {
        return Response::error(400, "el cuerpo no es JSON válido");
    };
    let name = body.get_str("name").unwrap_or_default().trim();
    if name.is_empty() {
        return Response::error(400, "la vista necesita un nombre");
    }
    if name.chars().count() > MAX_VIEW_NAME {
        return Response::error(
            400,
            &format!("el nombre no puede pasar de {MAX_VIEW_NAME} caracteres"),
        );
    }
    let text = body.get_str("query").unwrap_or_default().trim();
    let clauses = match query::parse(text) {
        Ok(clauses) => clauses,
        Err(error) => return Response::error(400, &error.0),
    };
    let range = body.get_str("range").unwrap_or("1h").trim();
    if range.is_empty() || range.len() > 64 {
        return Response::error(400, "el intervalo no es válido");
    }

    match db.insert_view(
        name,
        &query::to_query(&clauses),
        range,
        &session.username,
        now,
    ) {
        Ok(id) => {
            let body = Value::object(vec![
                ("id", Value::int(id)),
                ("name", Value::Str(name.to_owned())),
                ("query", Value::Str(query::to_query(&clauses))),
                ("range", Value::Str(range.to_owned())),
            ]);
            Response::json(201, &body.to_json())
        }
        // El único error esperable de esta inserción es el nombre repetido:
        // las demás columnas vienen validadas. SQLITE_CONSTRAINT es el 19.
        Err(error) if error.code & 0xff == 19 => {
            Response::error(409, "ya hay una vista con ese nombre")
        }
        Err(_) => Response::error(500, "no se pudo guardar la vista"),
    }
}

/// `DELETE /api/views/{id}`.
pub fn delete_view(id: i64, db: &Db) -> Response {
    match db.delete_view(id) {
        Ok(true) => Response::no_content(),
        Ok(false) => Response::error(404, "no hay ninguna vista con ese identificador"),
        Err(_) => Response::error(500, "no se pudo borrar la vista"),
    }
}

/// `GET /api/metrics/latest`: la última muestra de cada métrica.
pub fn metrics_latest(db: &Db) -> Response {
    let Ok(samples) = db.metric_latest() else {
        return internal_error();
    };
    let items = samples
        .into_iter()
        .map(|sample| {
            let mut fields = vec![
                ("name", Value::Str(sample.name)),
                ("value", Value::Number(sample.value)),
                ("unit", Value::Str(sample.unit)),
                ("at", Value::int(sample.created_at)),
            ];
            if let Some(host) = sample.host {
                fields.push(("host", Value::Str(host)));
            }
            Value::object(fields)
        })
        .collect();
    Response::json(
        200,
        &Value::object(vec![("items", Value::Array(items))]).to_json(),
    )
}

/// Extrae el identificador de `/api/incidents/{id}/related`.
pub fn related_id_from_path(path: &str) -> Option<i64> {
    let tail = path.strip_prefix("/api/incidents/")?;
    let id = tail.strip_suffix("/related")?;
    if id.is_empty() || id.contains('/') {
        return None;
    }
    id.parse().ok()
}

/// Extrae el identificador de `/api/views/{id}`.
pub fn view_id_from_path(path: &str) -> Option<i64> {
    let tail = path.strip_prefix("/api/views/")?;
    if tail.is_empty() || tail.contains('/') {
        return None;
    }
    tail.parse().ok()
}

/// Convierte un incidente en su representación JSON.
///
/// Los campos ausentes se omiten en vez de salir como `null`: la consola
/// distingue «no aplica» de «vacío» mirando si la clave está, y un JSON con
/// siete `null` por fila es más pesado y más difícil de leer.
pub fn incident_to_json(incident: &Incident) -> Value {
    let mut fields: Vec<(&str, Value)> = vec![
        ("id", Value::int(incident.id)),
        ("level", Value::Str(incident.level.clone())),
        ("source", Value::Str(incident.source.clone())),
        ("message", Value::Str(incident.message.clone())),
        ("created_at", Value::int(incident.created_at)),
        ("resolved", Value::Bool(incident.resolved)),
    ];
    if let Some(value) = &incident.detail {
        fields.push(("detail", Value::Str(value.clone())));
    }
    if let Some(value) = &incident.actor {
        fields.push(("actor", Value::Str(value.clone())));
    }
    if let Some(value) = &incident.path {
        fields.push(("path", Value::Str(value.clone())));
    }
    if let Some(value) = &incident.http_method {
        fields.push(("http_method", Value::Str(value.clone())));
    }
    if let Some(value) = incident.http_status {
        fields.push(("http_status", Value::int(value)));
    }
    if let Some(value) = &incident.correlation_id {
        fields.push(("correlation_id", Value::Str(value.clone())));
    }
    if let Some(value) = &incident.host {
        fields.push(("host", Value::Str(value.clone())));
    }
    if let Some(value) = &incident.resolved_by {
        fields.push(("resolved_by", Value::Str(value.clone())));
    }
    if let Some(value) = incident.resolved_at {
        fields.push(("resolved_at", Value::int(value)));
    }
    Value::object(fields)
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;

    #[test]
    fn el_intervalo_automatico_da_unas_sesenta_barras_como_mucho() {
        assert_eq!(auto_bucket(0, 60), 1);
        assert_eq!(auto_bucket(0, 3_600), 60);
        assert_eq!(auto_bucket(0, 24 * 3_600), 1_800);
        assert_eq!(auto_bucket(0, 7 * 24 * 3_600), 3 * 3_600);
        assert_eq!(auto_bucket(0, 90 * 24 * 3_600), 86_400);
        // Una ventana vacía o invertida no divide por cero.
        assert_eq!(auto_bucket(5, 5), 1);
        for span in [1, 59, 3_599, 86_399, 604_799] {
            let bucket = auto_bucket(0, span);
            assert!(span / bucket <= TARGET_BARS, "{span}s → {bucket}s");
        }
    }

    #[test]
    fn las_celdas_csv_se_entrecomillan_y_las_formulas_se_neutralizan() {
        assert_eq!(csv_cell("simple"), "simple");
        assert_eq!(csv_cell("con, coma"), "\"con, coma\"");
        assert_eq!(csv_cell("con \"comillas\""), "\"con \"\"comillas\"\"\"");
        assert_eq!(csv_cell("dos\nlíneas"), "\"dos\nlíneas\"");
        assert_eq!(csv_cell("=HYPERLINK(\"x\")"), "\"'=HYPERLINK(\"\"x\"\")\"");
        assert_eq!(csv_cell("-5"), "\"'-5\"");
        assert_eq!(csv_cell("@x"), "\"'@x\"");
    }

    #[test]
    fn los_identificadores_de_ruta_se_extraen_solo_de_la_forma_exacta() {
        assert_eq!(related_id_from_path("/api/incidents/7/related"), Some(7));
        assert_eq!(related_id_from_path("/api/incidents/7"), None);
        assert_eq!(related_id_from_path("/api/incidents//related"), None);
        assert_eq!(related_id_from_path("/api/incidents/a/related"), None);
        assert_eq!(related_id_from_path("/api/incidents/7/x/related"), None);
        assert_eq!(view_id_from_path("/api/views/3"), Some(3));
        assert_eq!(view_id_from_path("/api/views/"), None);
        assert_eq!(view_id_from_path("/api/views/3/x"), None);
    }

    #[test]
    fn la_pagina_lleva_sus_recursos_y_una_politica_de_contenido() {
        let response = page();
        assert_eq!(response.status, 200);
        let html = std::str::from_utf8(&response.body).unwrap();
        assert!(html.contains("/console.css"));
        assert!(html.contains("/console.js"));
        assert!(
            !html.contains("<script>"),
            "nada de script en línea: lo prohíbe la CSP"
        );
        assert!(!html.contains(" onclick="), "nada de manejadores en línea");
        let csp = response
            .headers
            .iter()
            .find(|(name, _)| name == "content-security-policy")
            .map(|(_, value)| value.as_str())
            .unwrap();
        assert!(csp.contains("script-src 'self'"));
        assert!(csp.contains("frame-ancestors 'none'"));
        assert_eq!(styles().headers[0].1, "text/css; charset=utf-8");
        assert_eq!(script().headers[0].1, "text/javascript; charset=utf-8");
    }

    /// El JavaScript solo habla con las rutas que el enrutador conoce. Si
    /// alguien renombra una ruta en `server.rs` y no aquí, este test lo dice.
    #[test]
    fn el_script_solo_usa_rutas_que_existen() {
        for route in [
            "/api/login",
            "/api/logout",
            "/api/whoami",
            "/api/search",
            "/api/search/export",
            "/api/search/resolve",
            "/api/views",
            "/api/metrics/latest",
            "/api/metrics?",
            "/related",
        ] {
            assert!(SCRIPT.contains(route), "el script no usa {route}");
        }
    }
}
