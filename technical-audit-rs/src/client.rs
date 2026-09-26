//! Cliente HTTP mínimo para hablar con el propio servicio de auditoría.
//!
//! # Por qué existe otro cliente
//!
//! [`crate::http`] es el lado servidor: lee peticiones y escribe respuestas. El
//! cuadro de mando necesita lo contrario, y no hay nada que reutilizar. Como el
//! módulo no puede descargar crates, esto son unos cien líneas sobre
//! `std::net::TcpStream`.
//!
//! # Por qué `Connection: close`
//!
//! Con HTTP/1.1 persistente habría que leer la longitud del cuerpo o las tramas
//! por trozos, distinguir una respuesta incompleta de una conexión caída, y
//! reutilizar el zócalo. Nada de eso aporta aquí: el cuadro de mando hace unas
//! pocas peticiones cada pocos segundos y prefiere la sencillez que se puede
//! auditar a la que ahorra un saludo TCP. Se pide el cierre, se lee hasta el fin
//! del flujo y se acaba.
//!
//! # Qué no hace
//!
//! Solo `http`, sin TLS. El servicio escucha en `127.0.0.1` por defecto y su
//! sesión viaja en una cabecera; ponerlo detrás de un proxy con TLS es una
//! decisión de despliegue, no de este cliente. Implementar TLS sin crates no es
//! razonable, y fingir que sí sería peor.

use std::fmt::Write as _;
use std::io::{Read, Write};
use std::net::TcpStream;
use std::time::Duration;

use crate::Error;
use crate::json::Value;

/// Tiempo de espera por defecto de cada operación de red.
///
/// Sin él, un servicio que acepta la conexión y deja de responder congelaría el
/// cuadro de mando para siempre, que es justo cuando más falta hace mirar.
const DEFAULT_TIMEOUT: Duration = Duration::from_secs(5);

/// Cliente del servicio de auditoría técnica.
#[derive(Debug, Clone)]
pub struct Client {
    host: String,
    port: u16,
    timeout: Duration,
}

impl Client {
    /// Construye el cliente a partir de una dirección `http://equipo:puerto`.
    ///
    /// # Errores
    ///
    /// Si el esquema no es `http`, si falta el equipo o si el puerto no es un
    /// número.
    pub fn from_url(url: &str) -> Result<Self, Error> {
        let trimmed = url.trim();
        let rest = trimmed
            .strip_prefix("http://")
            .ok_or_else(|| Error::Network(format!("se esperaba http://…, se recibió «{url}»")))?;
        // Se corta por la primera barra: una ruta en la dirección base no tiene
        // sentido aquí y aceptarla en silencio daría URLs duplicadas después.
        let authority = rest.split('/').next().unwrap_or("");
        let (host, port) = match authority.rsplit_once(':') {
            Some((host, port)) => (host, port),
            None => (authority, "8790"),
        };
        if host.is_empty() {
            return Err(Error::Network(format!("sin equipo en «{url}»")));
        }
        let port: u16 = port.parse().map_err(|_| {
            Error::Network(format!("el puerto «{port}» de «{url}» no es un número"))
        })?;
        Ok(Self {
            host: host.to_owned(),
            port,
            timeout: DEFAULT_TIMEOUT,
        })
    }

    /// Dirección del servicio, para mostrarla en la cabecera.
    #[must_use]
    pub fn origin(&self) -> String {
        format!("{}:{}", self.host, self.port)
    }

    /// Inicia sesión y devuelve el token de operador.
    ///
    /// # Errores
    ///
    /// Si el servicio no contesta, si las credenciales son rechazadas o si la
    /// respuesta no trae token.
    pub fn login(&self, username: &str, password: &str) -> Result<String, Error> {
        let body = format!(
            "{{\"username\":{},\"password\":{}}}",
            quote(username),
            quote(password)
        );
        let (status, text) = self.request("POST", "/api/login", None, Some(&body))?;
        if status == 401 {
            return Err(Error::Network(
                "credenciales rechazadas por el servicio".to_owned(),
            ));
        }
        if !(200..300).contains(&status) {
            return Err(Error::Network(format!(
                "el servicio contestó {status} al iniciar sesión"
            )));
        }
        let parsed = crate::json::parse(&text)
            .map_err(|error| Error::Network(format!("respuesta de sesión ilegible: {error}")))?;
        parsed
            .get_str("token")
            .map(str::to_owned)
            .ok_or_else(|| Error::Network("la sesión no traía token".to_owned()))
    }

    /// Lee una ruta autenticada y devuelve su JSON.
    ///
    /// # Errores
    ///
    /// Si el servicio no contesta, si la sesión no vale —que se informa aparte,
    /// porque quien llama puede querer volver a iniciar sesión— o si el cuerpo no
    /// es JSON.
    pub fn get_json(&self, path: &str, token: &str) -> Result<Value, Error> {
        let (status, text) = self.request("GET", path, Some(token), None)?;
        if status == 401 {
            return Err(Error::Network("sesión no válida o caducada".to_owned()));
        }
        if !(200..300).contains(&status) {
            return Err(Error::Network(format!("{path} contestó {status}")));
        }
        crate::json::parse(&text)
            .map_err(|error| Error::Network(format!("respuesta ilegible de {path}: {error}")))
    }

    /// Una petición completa: escribir, leer hasta el cierre y separar el cuerpo.
    fn request(
        &self,
        method: &str,
        path: &str,
        token: Option<&str>,
        body: Option<&str>,
    ) -> Result<(u16, String), Error> {
        let address = format!("{}:{}", self.host, self.port);
        let mut stream = TcpStream::connect(&address)
            .map_err(|error| Error::Network(format!("no hay servicio en {address}: {error}")))?;
        stream
            .set_read_timeout(Some(self.timeout))
            .and_then(|()| stream.set_write_timeout(Some(self.timeout)))
            .map_err(|error| {
                Error::Network(format!("no se pudo fijar el tiempo de espera: {error}"))
            })?;

        let mut head = String::with_capacity(256);
        // `write!` y no `push_str(&format!(…))`: cada cabecera formateada así
        // reserva una cadena intermedia que se descarta al instante.
        let _ = write!(head, "{method} {path} HTTP/1.1\r\nhost: {address}\r\n");
        head.push_str("accept: application/json\r\nconnection: close\r\n");
        if let Some(token) = token {
            let _ = write!(head, "authorization: Bearer {token}\r\n");
        }
        match body {
            Some(payload) => {
                let _ = write!(
                    head,
                    "content-type: application/json\r\ncontent-length: {}\r\n\r\n",
                    payload.len()
                );
                head.push_str(payload);
            }
            None => head.push_str("\r\n"),
        }

        stream.write_all(head.as_bytes()).map_err(|error| {
            Error::Network(format!("no se pudo enviar {method} {path}: {error}"))
        })?;

        let mut raw = String::new();
        stream
            .read_to_string(&mut raw)
            .map_err(|error| Error::Network(format!("no se pudo leer la respuesta: {error}")))?;

        let (head, body) = match raw.split_once("\r\n\r\n") {
            Some(parts) => parts,
            // Algunos servidores separan solo con \n. Aceptarlo cuesta una línea
            // y no aceptarlo convierte un detalle de formato en un fallo.
            None => raw.split_once("\n\n").unwrap_or((raw.as_str(), "")),
        };
        let status = head
            .lines()
            .next()
            .and_then(|line| line.split_whitespace().nth(1))
            .and_then(|code| code.parse::<u16>().ok())
            .ok_or_else(|| {
                Error::Network("la respuesta no traía una línea de estado reconocible".to_owned())
            })?;
        Ok((status, body.to_owned()))
    }
}

/// Entrecomilla un texto como literal JSON.
///
/// Escrito a mano porque no hay serializador: el módulo no descarga crates. Solo
/// se usa para las credenciales de la sesión, que es lo único que este cliente
/// envía, y escapa lo que puede romper el literal.
fn quote(text: &str) -> String {
    let mut out = String::with_capacity(text.len() + 2);
    out.push('"');
    for ch in text.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            other if (other as u32) < 0x20 => {
                let _ = write!(out, "\\u{:04x}", other as u32);
            }
            other => out.push(other),
        }
    }
    out.push('"');
    out
}

#[cfg(test)]
mod tests {
    #![allow(clippy::unwrap_used)]

    use super::*;

    #[test]
    fn acepta_una_diraccion_con_puerto_explicito() {
        let client = Client::from_url("http://127.0.0.1:8792").unwrap();
        assert_eq!(client.origin(), "127.0.0.1:8792");
    }

    #[test]
    fn completa_el_puerto_por_defecto_cuando_falta() {
        let client = Client::from_url("http://auditoria.local").unwrap();
        assert_eq!(client.origin(), "auditoria.local:8790");
    }

    #[test]
    fn ignora_una_ruta_pegada_a_la_direccion_base() {
        // Aceptarla en silencio produciría URLs con la ruta duplicada.
        let client = Client::from_url("http://127.0.0.1:8792/api").unwrap();
        assert_eq!(client.origin(), "127.0.0.1:8792");
    }

    #[test]
    fn rechaza_lo_que_no_es_http() {
        assert!(Client::from_url("https://127.0.0.1:8792").is_err());
        assert!(Client::from_url("127.0.0.1:8792").is_err());
        assert!(Client::from_url("http://").is_err());
        assert!(Client::from_url("http://127.0.0.1:not-a-port").is_err());
    }

    #[test]
    fn escapa_las_credenciales_para_que_no_rompan_el_literal() {
        // Sin el escapado, una contraseña con una comilla enviaría JSON inválido
        // y el fallo parecería del servicio.
        assert_eq!(quote("plana"), "\"plana\"");
        assert_eq!(quote("con \"comilla\""), "\"con \\\"comilla\\\"\"");
        assert_eq!(quote("salto\nlinea"), "\"salto\\nlinea\"");
        assert_eq!(quote("barra\\"), "\"barra\\\\\"");
    }

    #[test]
    fn un_servicio_que_no_esta_da_un_error_legible() {
        // Puerto sin escuchar. El mensaje tiene que decir dónde se intentó,
        // porque «conexión rehusada» a secas no distingue un fallo de una URL mal escrita.
        let client = Client::from_url("http://127.0.0.1:1").unwrap();
        let error = client.login("admin", "x").unwrap_err().to_string();
        assert!(error.contains("127.0.0.1:1"), "{error}");
    }
}
