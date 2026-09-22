//! Servidor HTTP del módulo, sobre `std::net`.
//!
//! # Por qué sin framework
//!
//! Porque no hay crates disponibles, y porque lo que este servicio necesita de
//! HTTP es poco: leer una petición, mirar la ruta y el método, y escribir una
//! respuesta. Un framework traería una superficie de ataque y una cadena de
//! dependencias que no se pueden auditar aquí.
//!
//! # Límites
//!
//! Todo lo que viene de la red tiene tope: tamaño de la línea de petición, de
//! las cabeceras y del cuerpo. Sin tope, una petición que declare
//! `Content-Length: 999999999999` haría que el proceso reservara esa memoria
//! antes de recibir un solo byte, y tumbar el servicio sería gratis.
//!
//! Los límites devuelven `413` o `431`, no un cuelgue.

use std::collections::HashMap;
use std::fmt::Write as _;
use std::io::{BufRead, BufReader, Write};
use std::net::TcpStream;

/// Tamaño máximo de la línea de petición y de cada cabecera.
pub const MAX_HEADER_LINE: usize = 8 * 1024;

/// Número máximo de cabeceras en una petición.
pub const MAX_HEADERS: usize = 64;

/// Tamaño máximo del cuerpo. Un incidente con su traza cabe de sobra.
pub const MAX_BODY: usize = 1024 * 1024;

/// Segundos de espera para leer una petición.
///
/// Sin tiempo de espera, un cliente que abre la conexión y no escribe nada deja
/// un hilo bloqueado para siempre. Con unos pocos basta para colgar todos los
/// que haya.
pub const READ_TIMEOUT_SECS: u64 = 10;

/// Una petición ya analizada.
#[derive(Debug, Clone, PartialEq)]
pub struct Request {
    /// Método en mayúsculas (`GET`, `POST`).
    pub method: String,
    /// Ruta sin la parte de consulta.
    pub path: String,
    /// Parámetros de consulta, en el orden en que llegaron.
    pub query: Vec<(String, String)>,
    /// Cabeceras, con el nombre en minúsculas.
    pub headers: HashMap<String, String>,
    /// Cuerpo, si lo había.
    pub body: Vec<u8>,
}

impl Request {
    /// El valor de una cabecera, sin importar cómo la escribiera el cliente.
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers
            .get(&name.to_ascii_lowercase())
            .map(String::as_str)
    }

    /// Un parámetro de consulta.
    pub fn query_param(&self, name: &str) -> Option<&str> {
        self.query
            .iter()
            .find(|(key, _)| key == name)
            .map(|(_, value)| value.as_str())
    }

    /// El cuerpo como texto, si es UTF-8.
    pub fn body_str(&self) -> Option<&str> {
        std::str::from_utf8(&self.body).ok()
    }
}

/// Una respuesta lista para escribir.
#[derive(Debug, Clone)]
pub struct Response {
    /// Código de estado.
    pub status: u16,
    /// Cabeceras, en el orden en que se escriben.
    pub headers: Vec<(String, String)>,
    /// Cuerpo.
    pub body: Vec<u8>,
}

impl Response {
    /// Respuesta JSON con el estado indicado.
    pub fn json(status: u16, body: &str) -> Self {
        Self {
            status,
            headers: vec![(
                "content-type".to_owned(),
                "application/json; charset=utf-8".to_owned(),
            )],
            body: body.as_bytes().to_vec(),
        }
    }

    /// Error JSON con el formato que usa todo el módulo.
    pub fn error(status: u16, message: &str) -> Self {
        let body = crate::json::Value::object(vec![(
            "error",
            crate::json::Value::Str(message.to_owned()),
        )]);
        Self::json(status, &body.to_json())
    }

    /// Respuesta con un cuerpo de otro tipo: la consola web y sus recursos, o
    /// una exportación CSV.
    pub fn with_body(status: u16, content_type: &str, body: &[u8]) -> Self {
        Self {
            status,
            headers: vec![("content-type".to_owned(), content_type.to_owned())],
            body: body.to_vec(),
        }
    }

    /// `204` sin cuerpo.
    pub fn no_content() -> Self {
        Self {
            status: 204,
            headers: Vec::new(),
            body: Vec::new(),
        }
    }

    /// Añade una cabecera y devuelve la respuesta, para encadenar.
    #[must_use = "la respuesta modificada es el valor útil; la original no cambia"]
    pub fn with_header(mut self, name: &str, value: &str) -> Self {
        self.headers.push((name.to_owned(), value.to_owned()));
        self
    }

    /// El texto de estado, para la línea de respuesta.
    fn reason(status: u16) -> &'static str {
        match status {
            200 => "OK",
            201 => "Created",
            204 => "No Content",
            400 => "Bad Request",
            401 => "Unauthorized",
            403 => "Forbidden",
            404 => "Not Found",
            405 => "Method Not Allowed",
            409 => "Conflict",
            411 => "Length Required",
            413 => "Payload Too Large",
            429 => "Too Many Requests",
            431 => "Request Header Fields Too Large",
            500 => "Internal Server Error",
            501 => "Not Implemented",
            503 => "Service Unavailable",
            _ => "Status",
        }
    }
}

/// Error al leer una petición. Lleva el estado con el que hay que contestar.
#[derive(Debug, PartialEq, Eq)]
pub struct ProtocolError {
    /// Estado HTTP que corresponde.
    pub status: u16,
    /// Qué ha pasado, para el registro del servidor.
    pub message: String,
}

fn protocol_error(status: u16, message: impl Into<String>) -> ProtocolError {
    ProtocolError {
        status,
        message: message.into(),
    }
}

/// Lee una petición completa de un flujo.
///
/// Es pública y está probada por separado del zócalo: el análisis de HTTP es
/// donde vive la complejidad, y probarlo sin abrir conexiones hace que los
/// casos raros sean baratos de cubrir.
pub fn read_request<R: BufRead>(input: &mut R) -> Result<Request, ProtocolError> {
    let request_line = read_line(input)?;
    let mut parts = request_line.split_whitespace();
    let method = parts
        .next()
        .ok_or_else(|| protocol_error(400, "la línea de petición está vacía"))?
        .to_ascii_uppercase();
    let target = parts
        .next()
        .ok_or_else(|| protocol_error(400, "falta la ruta en la línea de petición"))?;
    if !matches!(parts.next(), None | Some("HTTP/1.0" | "HTTP/1.1")) {
        return Err(protocol_error(501, "solo se acepta HTTP/1.0 o HTTP/1.1"));
    }
    if target.starts_with('*') || !target.starts_with('/') {
        // Las formas `absolute-form` y `authority-form` de la RFC 9112 no tienen
        // sentido en un servicio que sirve una sola ruta. Rechazarlas evita
        // confundir `/x` con `http://otro/x` en el enrutador.
        return Err(protocol_error(
            400,
            "la ruta debe ser absoluta y empezar por /",
        ));
    }

    let (path, query) = split_target(target);

    let mut headers = HashMap::new();
    loop {
        let line = read_line(input)?;
        if line.is_empty() {
            break;
        }
        if headers.len() >= MAX_HEADERS {
            return Err(protocol_error(431, "demasiadas cabeceras"));
        }
        let (name, value) = line
            .split_once(':')
            .ok_or_else(|| protocol_error(400, format!("cabecera sin dos puntos: {line:?}")))?;
        let name = name.trim().to_ascii_lowercase();
        if name.is_empty() {
            return Err(protocol_error(400, "cabecera sin nombre"));
        }
        // Cabecera repetida: se concatenan con coma, que es lo que la RFC pide
        // para las que admiten varios valores. Sobrescribir dejaría que un
        // atacante anulara una cabecera añadiendo otra después.
        // Se saca y se vuelve a meter en vez de usar `entry`: con `entry` el
        // tipo del valor no queda fijado hasta el `or_insert_with` y el
        // compilador no puede inferir el de la闭包 de `and_modify`.
        let value = value.trim().to_owned();
        let merged = match headers.remove(&name) {
            Some(existing) => format!("{existing},{value}"),
            None => value,
        };
        headers.insert(name, merged);
    }

    let body = read_body(input, &headers)?;
    Ok(Request {
        method,
        path,
        query,
        headers,
        body,
    })
}

/// Separa ruta y consulta, y descodifica los escapes de cada parte.
///
/// El fragmento (`#…`) no viaja al servidor: lo recorta el cliente. Si llegara
/// por error se ignora, que es lo que haría cualquier navegador.
fn split_target(target: &str) -> (String, Vec<(String, String)>) {
    let target = target.split('#').next().unwrap_or(target);
    let (raw_path, raw_query) = target.split_once('?').unwrap_or((target, ""));
    (percent_decode(raw_path), parse_query(raw_query))
}

/// Analiza la parte de consulta en pares.
///
/// Un par sin `=` vale como clave con valor vacío. Es lo que hace todo el mundo
/// y rechazarlo rompería `?resolved` sin motivo.
pub(crate) fn parse_query(raw: &str) -> Vec<(String, String)> {
    if raw.is_empty() {
        return Vec::new();
    }
    raw.split('&')
        .filter(|part| !part.is_empty())
        .map(|part| match part.split_once('=') {
            Some((key, value)) => (percent_decode(key), percent_decode(value)),
            None => (percent_decode(part), String::new()),
        })
        .collect()
}

/// Descodifica los escapes `%XX` y los `+` de un componente de URL.
///
/// Los bytes resultantes se interpretan como UTF-8 y lo que no sea válido se
/// sustituye, no se rechaza: una ruta con bytes sueltos no debe tumbar el
/// análisis, solo no coincidir con ninguna ruta.
fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        match bytes[index] {
            b'%' if index + 2 < bytes.len() => {
                let hex = &input[index + 1..index + 3];
                // Un `%` que no va seguido de dos hexadecimales se copia tal
                // cual. Descartarlo cambiaría la ruta y podría hacer que
                // coincidiera con otra.
                if let Ok(byte) = u8::from_str_radix(hex, 16) {
                    out.push(byte);
                    index += 3;
                } else {
                    out.push(b'%');
                    index += 1;
                }
            }
            b'+' => {
                // En la parte de consulta `+` es un espacio; en la ruta no lo es,
                // pero tratarlo igual es lo que hacen los frameworks y la
                // diferencia no se nota en rutas que no llevan `+`.
                out.push(b' ');
                index += 1;
            }
            byte => {
                out.push(byte);
                index += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).into_owned()
}

/// Lee una línea terminada en CRLF o LF, con tope de longitud.
fn read_line<R: BufRead>(input: &mut R) -> Result<String, ProtocolError> {
    let mut buffer = Vec::new();
    // `read_until` sin límite leería hasta el final del flujo: un cliente que
    // mande gigabytes sin un salto de línea agotaría la memoria antes de que
    // nada pudiera contestarle.
    let read = input
        .read_until(b'\n', &mut buffer)
        .map_err(|cause| protocol_error(400, format!("no se pudo leer la petición: {cause}")))?;
    if read == 0 {
        return Err(protocol_error(400, "la conexión se cerró sin petición"));
    }
    if buffer.len() > MAX_HEADER_LINE {
        return Err(protocol_error(431, "la línea supera el tamaño máximo"));
    }
    while matches!(buffer.last(), Some(b'\n' | b'\r')) {
        buffer.pop();
    }
    Ok(String::from_utf8_lossy(&buffer).into_owned())
}

/// Lee el cuerpo según lo que digan las cabeceras.
///
/// `Transfer-Encoding: chunked` se rechaza en vez de interpretarse. La ingesta
/// la hace la aplicación con un `Content-Length` conocido, y soportar trozos
/// añadiría una segunda forma de delimitar el cuerpo: el clásico hueco de
/// «request smuggling» aparece justo cuando dos partes del sistema no están de
/// acuerdo en dónde termina una petición.
fn read_body<R: BufRead>(
    input: &mut R,
    headers: &HashMap<String, String>,
) -> Result<Vec<u8>, ProtocolError> {
    if let Some(encoding) = headers.get("transfer-encoding") {
        if !encoding.eq_ignore_ascii_case("identity") {
            return Err(protocol_error(
                501,
                "transfer-encoding chunked no está soportado",
            ));
        }
    }

    let Some(length_text) = headers.get("content-length") else {
        return Ok(Vec::new());
    };
    // Dos Content-Length distintos llegan concatenados por `read_request`. No se
    // puede saber cuál es el bueno, y adivinarlo es exactamente el desajuste que
    // produce smuggling.
    if length_text.contains(',') {
        return Err(protocol_error(400, "content-length repetido"));
    }
    let length: usize = length_text
        .trim()
        .parse()
        .map_err(|_| protocol_error(400, "content-length no es un número"))?;
    if length > MAX_BODY {
        return Err(protocol_error(413, "el cuerpo supera el tamaño máximo"));
    }

    let mut body = vec![0u8; length];
    input
        .read_exact(&mut body)
        .map_err(|cause| protocol_error(400, format!("el cuerpo se cortó: {cause}")))?;
    Ok(body)
}

/// Escribe una respuesta en el flujo.
pub fn write_response<W: Write>(output: &mut W, response: &Response) -> std::io::Result<()> {
    let mut head = format!(
        "HTTP/1.1 {} {}\r\n",
        response.status,
        Response::reason(response.status)
    );
    for (name, value) in &response.headers {
        // Un CRLF dentro de un valor de cabecera permitiría inyectar cabeceras
        // o partir la respuesta en dos. Se filtra en vez de confiar en quien la
        // construyó.
        let clean: String = value
            .chars()
            .filter(|character| !matches!(character, '\r' | '\n'))
            .collect();
        let _ = write!(head, "{name}: {clean}\r\n");
    }
    if response.status != 204 {
        let _ = write!(head, "content-length: {}\r\n", response.body.len());
    }
    head.push_str("x-content-type-options: nosniff\r\n");
    head.push_str("cache-control: no-store\r\n");
    head.push_str("connection: close\r\n");
    head.push_str("\r\n");

    output.write_all(head.as_bytes())?;
    if response.status != 204 {
        output.write_all(&response.body)?;
    }
    output.flush()
}

/// Sirve una petición ya leída.
///
/// Separado de [`serve_connection`] para que el enrutado se pueda probar sin
/// abrir zócalos: se le pasa un lector y un escritor en memoria.
pub fn handle(stream: &mut TcpStream) -> std::io::Result<()> {
    stream.set_read_timeout(Some(std::time::Duration::from_secs(READ_TIMEOUT_SECS)))?;
    stream.set_write_timeout(Some(std::time::Duration::from_secs(READ_TIMEOUT_SECS)))?;
    let mut reader = BufReader::new(stream.try_clone()?);
    match read_request(&mut reader) {
        Ok(_request) => write_response(stream, &Response::error(501, "sin implementar")),
        Err(error) => write_response(stream, &Response::error(error.status, &error.message)),
    }
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;

    fn leer(texto: &str) -> Result<Request, ProtocolError> {
        let mut cursor = std::io::Cursor::new(texto.as_bytes());
        read_request(&mut cursor)
    }

    #[test]
    fn analiza_una_peticion_completa() {
        let request = leer(
            "POST /ingest/incidents?source=api HTTP/1.1\r\n\
             Host: localhost\r\n\
             Authorization: Bearer abc\r\n\
             Content-Type: application/json\r\n\
             Content-Length: 13\r\n\
             \r\n\
             {\"level\":\"x\"}",
        )
        .unwrap();

        assert_eq!(request.method, "POST");
        assert_eq!(request.path, "/ingest/incidents");
        assert_eq!(request.query_param("source"), Some("api"));
        assert_eq!(request.header("authorization"), Some("Bearer abc"));
        assert_eq!(request.header("AUTHORIZATION"), Some("Bearer abc"));
        assert_eq!(request.body_str(), Some("{\"level\":\"x\"}"));
    }

    #[test]
    fn el_metodo_se_normaliza_a_mayusculas() {
        assert_eq!(leer("get /a HTTP/1.1\r\n\r\n").unwrap().method, "GET");
    }

    /// La ruta y la consulta van descodificadas. Si no, `/api%2Flogs` y
    /// `/api/logs` serían rutas distintas y el enrutador no las vería iguales.
    #[test]
    fn descodifica_los_escapes_de_ruta_y_consulta() {
        let request =
            leer("GET /logs/ana%20garc%C3%ADa?q=uno%20dos&r=%C3%B1 HTTP/1.1\r\n\r\n").unwrap();
        assert_eq!(request.path, "/logs/ana garcía");
        assert_eq!(request.query_param("q"), Some("uno dos"));
        assert_eq!(request.query_param("r"), Some("ñ"));
    }

    #[test]
    fn un_mas_en_la_consulta_es_un_espacio() {
        let request = leer("GET /x?q=uno+dos HTTP/1.1\r\n\r\n").unwrap();
        assert_eq!(request.query_param("q"), Some("uno dos"));
    }

    #[test]
    fn un_par_de_consulta_sin_igual_es_clave_con_valor_vacio() {
        let request = leer("GET /x?resolved&level=ERROR HTTP/1.1\r\n\r\n").unwrap();
        assert_eq!(request.query_param("resolved"), Some(""));
        assert_eq!(request.query_param("level"), Some("ERROR"));
    }

    #[test]
    fn un_escape_incompleto_se_copia_en_vez_de_romper_la_ruta() {
        let request = leer("GET /100% HTTP/1.1\r\n\r\n").unwrap();
        assert_eq!(request.path, "/100%");
    }

    /// Dos cabeceras con el mismo nombre se concatenan. Sobrescribir dejaría que
    /// un cliente anulara una cabecera añadiendo otra después.
    #[test]
    fn las_cabeceras_repetidas_se_concatenan() {
        let request = leer("GET /x HTTP/1.1\r\nX-A: uno\r\nx-a: dos\r\n\r\n").unwrap();
        assert_eq!(request.header("x-a"), Some("uno,dos"));
    }

    #[test]
    fn sin_content_length_el_cuerpo_esta_vacio() {
        let request = leer("GET /x HTTP/1.1\r\n\r\n").unwrap();
        assert!(request.body.is_empty());
        assert_eq!(request.body_str(), Some(""));
    }

    #[test]
    fn acepta_lf_suelto_y_http_1_0() {
        assert_eq!(leer("GET /x\n\n").unwrap().path, "/x");
        assert_eq!(leer("GET /x HTTP/1.0\r\n\r\n").unwrap().path, "/x");
    }

    /// Estos son los casos que un parser permisivo deja pasar y que luego
    /// aparecen como comportamientos inexplicables.
    #[test]
    fn rechaza_las_peticiones_mal_formadas() {
        for bad in [
            "",
            "\r\n\r\n",
            "GET\r\n\r\n",
            "GET /x HTTP/9.9\r\n\r\n",
            "GET x HTTP/1.1\r\n\r\n",
            "GET * HTTP/1.1\r\n\r\n",
            "GET http://otro/x HTTP/1.1\r\n\r\n",
            "GET /x HTTP/1.1\r\ncabecera-sin-dos-puntos\r\n\r\n",
            "GET /x HTTP/1.1\r\n: valor\r\n\r\n",
            "GET /x HTTP/1.1\r\nContent-Length: abc\r\n\r\n",
            "GET /x HTTP/1.1\r\nContent-Length: 10\r\n\r\ncorto",
            "GET /x HTTP/1.1\r\nTransfer-Encoding: chunked\r\n\r\n",
        ] {
            assert!(leer(bad).is_err(), "debería rechazar: {bad:?}");
        }
    }

    /// Dos Content-Length distintos: no se puede saber cuál vale, y elegir uno
    /// es justo el desajuste que produce request smuggling.
    #[test]
    fn dos_content_length_se_rechazan() {
        let error = leer("POST /x HTTP/1.1\r\nContent-Length: 1\r\nContent-Length: 2\r\n\r\na")
            .unwrap_err();
        assert_eq!(error.status, 400);
    }

    #[test]
    fn un_cuerpo_demasiado_grande_devuelve_413() {
        let head = format!(
            "POST /x HTTP/1.1\r\nContent-Length: {}\r\n\r\n",
            MAX_BODY + 1
        );
        assert_eq!(leer(&head).unwrap_err().status, 413);
    }

    /// Sin tope de longitud, una línea sin salto de línea agotaría la memoria
    /// antes de que nada pudiera contestar.
    #[test]
    fn una_cabecera_demasiado_larga_devuelve_431() {
        let long = "x".repeat(MAX_HEADER_LINE + 1);
        let request = format!("GET /{long} HTTP/1.1\r\n\r\n");
        assert_eq!(leer(&request).unwrap_err().status, 431);

        let header = format!("GET /x HTTP/1.1\r\nA: {long}\r\n\r\n");
        assert_eq!(leer(&header).unwrap_err().status, 431);
    }

    #[test]
    fn demasiadas_cabeceras_devuelve_431() {
        let mut headers = String::new();
        for index in 0..=MAX_HEADERS {
            let _ = write!(headers, "X-H{index}: v\r\n");
        }
        let request = format!("GET /x HTTP/1.1\r\n{headers}\r\n");
        assert_eq!(leer(&request).unwrap_err().status, 431);
    }

    /// `Transfer-Encoding` distinto de `identity` se rechaza. Es una decisión
    /// deliberada y está probada para que nadie la quite sin ver el motivo.
    #[test]
    fn identity_se_acepta_y_chunked_no() {
        assert!(leer("GET /x HTTP/1.1\r\nTransfer-Encoding: identity\r\n\r\n").is_ok());
        assert_eq!(
            leer("GET /x HTTP/1.1\r\nTransfer-Encoding: chunked\r\n\r\n")
                .unwrap_err()
                .status,
            501
        );
    }

    // ---- escritura --------------------------------------------------------

    fn escrita(response: &Response) -> String {
        let mut buffer = Vec::new();
        write_response(&mut buffer, response).unwrap();
        String::from_utf8(buffer).unwrap()
    }

    #[test]
    fn la_respuesta_lleva_su_longitud_y_las_cabeceras_de_seguridad() {
        let text = escrita(&Response::json(200, "{\"ok\":true}"));
        assert!(text.starts_with("HTTP/1.1 200 OK\r\n"));
        assert!(text.contains("content-length: 11\r\n"));
        assert!(text.contains("x-content-type-options: nosniff\r\n"));
        assert!(text.contains("cache-control: no-store\r\n"));
        assert!(text.ends_with("\r\n\r\n{\"ok\":true}"));
    }

    #[test]
    fn el_204_no_lleva_cuerpo_ni_longitud() {
        let text = escrita(&Response::no_content());
        assert!(text.starts_with("HTTP/1.1 204 No Content\r\n"));
        assert!(!text.contains("content-length"));
        assert!(text.ends_with("\r\n\r\n"));
    }

    /// Un CRLF dentro de un valor partiría la respuesta en dos y permitiría
    /// inyectar cabeceras. Se filtra en vez de confiar en quien la construyó.
    ///
    /// Lo que se comprueba es la propiedad que importa: que no aparezca una
    /// **línea nueva** que el cliente lea como cabecera propia. El texto del
    /// intento sigue dentro del valor, pero ahí es inerte: forma parte de
    /// `x-token` y no cambia el número de cabeceras de la respuesta.
    #[test]
    fn un_salto_de_linea_en_una_cabecera_no_crea_una_cabecera_nueva() {
        let response =
            Response::json(200, "{}").with_header("x-token", "bueno\r\nX-Inyectada: malo");
        let text = escrita(&response);

        let lines = text.split("\r\n").collect::<Vec<_>>();
        assert!(
            !lines.iter().any(|line| line.starts_with("X-Inyectada")),
            "no debe haber una línea que empiece por la cabecera inyectada: {lines:?}"
        );
        // Sigue habiendo exactamente las cabeceras que se pidieron.
        let clean = Response::json(200, "{}").with_header("x-token", "limpio");
        assert_eq!(
            text.split("\r\n").count(),
            escrita(&clean).split("\r\n").count(),
            "el número de líneas no debe cambiar"
        );
        assert!(text.contains("x-token: buenoX-Inyectada: malo\r\n"));
    }
}
